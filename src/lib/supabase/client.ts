import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { validatePublicEnv } from "@/lib/env";
import type { Database } from "@/types/db";

let cachedClient: SupabaseClient<Database> | null = null;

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
