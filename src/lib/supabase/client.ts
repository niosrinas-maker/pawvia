import { createBrowserClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { validatePublicEnv } from "@/lib/env";
import type { Database } from "@/types/db";

let cachedClient: SupabaseClient<Database> | null = null;
let cachedAdminBrowserClient: SupabaseClient<Database> | null = null;

/**
 * Returns the browser Supabase client via @supabase/supabase-js,
 * or null if public environment variables are not yet configured.
 */
export function getSupabaseBrowserClient(): SupabaseClient<Database> | null {
  if (cachedClient) return cachedClient;

  const envResult = validatePublicEnv();
  if (!envResult.ok || !envResult.data) {
    return null;
  }

  cachedClient = createClient<Database>(
    envResult.data.NEXT_PUBLIC_SUPABASE_URL,
    envResult.data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
  return cachedClient;
}

/**
 * Returns a cookie-backed @supabase/ssr browser client for /admin routes so
 * direct Supabase Storage uploads carry the authenticated admin session JWT.
 */
export function getAdminSupabaseBrowserClient(): SupabaseClient<Database> | null {
  if (cachedAdminBrowserClient) return cachedAdminBrowserClient;

  const envResult = validatePublicEnv();
  if (!envResult.ok || !envResult.data) {
    return null;
  }

  cachedAdminBrowserClient = createBrowserClient<Database>(
    envResult.data.NEXT_PUBLIC_SUPABASE_URL,
    envResult.data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ) as unknown as SupabaseClient<Database>;
  return cachedAdminBrowserClient;
}
