import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .trim()
    .url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL"),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string()
    .trim()
    .min(20, "NEXT_PUBLIC_SUPABASE_ANON_KEY is required"),
  NEXT_PUBLIC_WHATSAPP_NUMBER: z
    .string()
    .trim()
    .regex(/^\d{8,15}$/, "NEXT_PUBLIC_WHATSAPP_NUMBER must contain digits only (e.g. 965XXXXXXXX)"),
  NEXT_PUBLIC_SITE_URL: z
    .string()
    .trim()
    .url()
    .optional()
    .default("http://localhost:3000"),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

export interface EnvValidationResult {
  ok: boolean;
  data: PublicEnv | null;
  issues: Array<{ variable: string; message: string }>;
}

/**
 * Reads public environment variables statically so Next.js inlines them in client bundles,
 * and validates them with Zod without throwing at module evaluation time.
 */
export function validatePublicEnv(): EnvValidationResult {
  const raw = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_WHATSAPP_NUMBER: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  };

  const parsed = publicEnvSchema.safeParse(raw);
  if (parsed.success) {
    return {
      ok: true,
      data: parsed.data,
      issues: [],
    };
  }

  return {
    ok: false,
    data: null,
    issues: parsed.error.issues.map((issue) => ({
      variable: String(issue.path[0] ?? "ENV"),
      message: issue.message,
    })),
  };
}

/**
 * Launch flag controlling whether placeholder-image demo items & demo badges appear.
 * Defaults to false when unset or anything other than "true".
 */
export function shouldShowDemoContent(): boolean {
  return process.env.NEXT_PUBLIC_SHOW_DEMO === "true";
}

/**
 * Returns configured Instagram profile URL or null if unset/blank.
 */
export function getInstagramUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_INSTAGRAM_URL?.trim();
  return url ? url : null;
}

export function getPublicEnv(): PublicEnv {
  const result = validatePublicEnv();
  if (!result.ok || !result.data) {
    const summary = result.issues.map((i) => `${i.variable}: ${i.message}`).join("; ");
    throw new Error(`Missing or invalid environment variables: ${summary}`);
  }
  return result.data;
}
