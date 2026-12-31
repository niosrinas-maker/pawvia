import { redirect } from "next/navigation";
import { createSessionServerClient } from "@/lib/supabase/server";

export interface AdminSessionContext {
  userId: string;
  email: string;
}

export function isAdminJwtUser(user: { app_metadata?: Record<string, unknown> } | null): boolean {
  return Boolean(user && user.app_metadata?.role === "admin");
}

/**
 * Verifies the active Supabase session cookie and admin app_metadata role in Server Components.
 * Redirects to /admin/login or /admin/access-denied if unauthorized.
 */
export async function requireAdminSession(): Promise<AdminSessionContext> {
  const supabase = await createSessionServerClient();
  if (!supabase) {
    redirect("/admin/login");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  if (!isAdminJwtUser(user)) {
    redirect("/admin/access-denied");
  }

  return {
    userId: user.id,
    email: user.email ?? "",
  };
}

type ProductsCountClient = {
  from: (table: "products") => {
    select: (
      columns: string,
      options?: { count?: "exact" | "planned" | "estimated"; head?: boolean },
    ) => PromiseLike<{ count: number | null; error: unknown }>;
  };
};

/**
 * Exact real DB product count matching the /admin/products "All (N)" query.
 */
export async function getAdminProductCount(
  supabase: ProductsCountClient,
): Promise<number> {
  const { count, error } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true });
  if (error || typeof count !== "number") {
    return 0;
  }
  return count;
}
