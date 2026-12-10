# Keystatic in Astro

This template shows how you can use Keystatic in an Astro site.

To setup:

```bash
npm install
```

To run:

```
npm run dev
```

Admin UI: [http://127.0.0.1:4321/keystatic](http://127.0.0.1:4321/keystatic)

Homepage: [http://localhost:4321](http://localhost:4321)

## RSVP email

The RSVP form sends registrations through Gmail SMTP. Configure these environment variables on the server:

- `SMTP_HOST=smtp.gmail.com`
- `SMTP_PORT=465`
- `SMTP_USER` — the Gmail address used to send the notification
- `SMTP_PASS` — a Google App Password for that account
- `TARGET_EMAIL` — the address that receives registrations
- `SANITY_API_TOKEN` — a server-side Sanity token with write access to the production dataset

Use a Google App Password (with 2-Step Verification enabled), not the account password. Keep these values server-side and do not commit them to the repository.
