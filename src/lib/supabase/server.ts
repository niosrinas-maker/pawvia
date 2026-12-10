import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { validatePublicEnv } from "@/lib/env";
import type { Database } from "@/types/db";

/**
 * Public anonymous server client via @supabase/supabase-js for catalog queries.
 * Does not touch request cookies so public storefront pages remain fast and cacheable.
 */
export function createPublicServerClient(): SupabaseClient<Database> | null {
  const envResult = validatePublicEnv();
  if (!envResult.ok || !envResult.data) {
    return null;
  }

  return createClient<Database>(
    envResult.data.NEXT_PUBLIC_SUPABASE_URL,
    envResult.data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
}

/**
 * Cookie-backed server client via @supabase/ssr, used ONLY for /admin and customer account sessions.
 */
export async function createSessionServerClient(): Promise<SupabaseClient<Database> | null> {
  const envResult = validatePublicEnv();
  if (!envResult.ok || !envResult.data) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(
    envResult.data.NEXT_PUBLIC_SUPABASE_URL,
    envResult.data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Ignored when called from a Server Component without mutable cookies.
          }
        },
      },
    },
  ) as unknown as SupabaseClient<Database>;
}
