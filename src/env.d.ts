/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

declare module 'sanity:client' {
  import type { SanityClient } from '@sanity/client';

  export const sanityClient: SanityClient;
}

interface ImportMetaEnv {
  readonly SMTP_HOST?: string;
  readonly SMTP_PORT?: string;
  readonly SMTP_USER?: string;
  readonly SMTP_PASS?: string;
  readonly TARGET_EMAIL?: string;
  readonly SANITY_API_TOKEN?: string;
}
