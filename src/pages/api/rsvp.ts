import type { APIRoute } from "astro";
import { sanityClient } from "sanity:client";
import { defineQuery } from "groq";
import nodemailer from "nodemailer";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_REQUEST_SIZE = 12_000;
const RSVP_SETTINGS_QUERY = defineQuery(`*[_id == "rsvpSettings"][0]{
  registrationOpensOn,
  registrationClosesOn
}`);

function jsonResponse(message: string, status: number): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
///

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

function getDateInTimeZone(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const dateParts = new Map(parts.map(({ type, value }) => [type, value]));
  const year = dateParts.get("year");
  const month = dateParts.get("month");
  const day = dateParts.get("day");

  if (!year || !month || !day) {
    throw new Error("Unable to determine the date in the visitor's time zone.");
  }

  return `${year}-${month}-${day}`;
}

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const requestBody = await request.text();
  if (requestBody.length > MAX_REQUEST_SIZE) {
    return jsonResponse("Your submission is too large.", 413);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(requestBody);
  } catch {
    return jsonResponse("Please submit a valid form.", 400);
  }

  if (!isRecord(payload)) {
    return jsonResponse("Please submit a valid form.", 400);
  }

  const { name, links, email, reason, timeZone } = payload;
  if (
    typeof name !== "string" ||
    typeof links !== "string" ||
    typeof email !== "string" ||
    typeof reason !== "string" ||
    typeof timeZone !== "string" ||
    timeZone.length > 100 ||
    !isValidTimeZone(timeZone)
  ) {
    return jsonResponse("Please complete all fields.", 400);
  }

  const cleanName = name.trim();
  const cleanLinks = links.trim();
  const cleanEmail = email.trim();
  const cleanReason = reason.trim();

  if (!cleanName || cleanName.length > 200) {
    return jsonResponse("Enter a name of 1 to 200 characters.", 400);
  }
  if (!cleanLinks || cleanLinks.length > 500) {
    return jsonResponse("Enter links of 1 to 500 characters.", 400);
  }
  if (!EMAIL_PATTERN.test(cleanEmail) || cleanEmail.length > 254) {
    return jsonResponse("Enter a valid email address.", 400);
  }
  if (!cleanReason || cleanReason.length > 5000) {
    return jsonResponse("Enter a reason of 1 to 5000 characters.", 400);
  }

  const env = import.meta.env.DEV ? import.meta.env : process.env;
  const smtpUser = env.SMTP_USER;
  const smtpPass = env.SMTP_PASS;
  const targetEmail = env.TARGET_EMAIL;
  const sanityToken = env.SANITY_API_TOKEN;
  const smtpHost = env.SMTP_HOST || "smtp.gmail.com";
  const smtpPort = Number(env.SMTP_PORT || "465");

  if (
    !smtpUser ||
    !smtpPass ||
    !targetEmail ||
    !sanityToken ||
    !Number.isInteger(smtpPort) ||
    smtpPort < 1 ||
    smtpPort > 65535
  ) {
    console.error(
      "RSVP submission is missing valid SMTP_USER, SMTP_PASS, TARGET_EMAIL, SANITY_API_TOKEN, or SMTP_PORT configuration.",
    );
    return jsonResponse(
      "Registration is not configured. Please try again later.",
      503,
    );
  }

  const writeClient = sanityClient.withConfig({
    token: sanityToken,
    useCdn: false,
  });

  let registrationSettings;
  try {
    registrationSettings = await writeClient.fetch(RSVP_SETTINGS_QUERY);
  } catch (error) {
    console.error("Failed to verify the RSVP registration window in Sanity.", error);
    return jsonResponse(
      "Unable to verify whether registration is open. Please try again later.",
      502,
    );
  }

  const today = getDateInTimeZone(timeZone);
  const registrationOpensOn = registrationSettings?.registrationOpensOn;
  const registrationClosesOn = registrationSettings?.registrationClosesOn;
  if (
    typeof registrationOpensOn !== "string" ||
    typeof registrationClosesOn !== "string" ||
    today < registrationOpensOn ||
    today > registrationClosesOn
  ) {
    return jsonResponse("Registration is currently closed.", 403);
  }

  const submission = await writeClient
    .create({
      _type: "rsvpSubmission",
      name: cleanName,
      links: cleanLinks,
      email: cleanEmail,
      reason: cleanReason,
      status: "Submitted",
    })
    .catch((error: unknown) => {
      console.error("Failed to save RSVP registration to Sanity.", error);
      return null;
    });

  if (!submission) {
    return jsonResponse(
      "Unable to save your registration right now. Please try again later.",
      502,
    );
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    requireTLS: smtpPort === 587,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  try {
    await transporter.sendMail({
      from: {
        name: "Phantom Ball Registration",
        address: smtpUser,
      },
      to: targetEmail,
      replyTo: cleanEmail,
      subject: "New Phantom Ball registration",
      text: `Name: ${cleanName}\nLinks: ${cleanLinks}\nEmail: ${cleanEmail}\n\nReason to join:\n${cleanReason}`,
    });
  } catch (error) {
    console.error(
      `RSVP submission ${submission._id} was saved, but the notification email failed.`,
      error,
    );
    return jsonResponse(
      "Your registration was saved, but the notification email could not be sent. The team can still review your submission.",
      200,
    );
  }

  return jsonResponse("We will process your request shortly.", 200);
};
