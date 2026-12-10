import { NextResponse } from "next/server";
import { isAdminJwtUser } from "@/lib/supabase/admin";
import { createSessionServerClient } from "@/lib/supabase/server";

export async function getAuthorizedAdminClient() {
  const supabase = await createSessionServerClient();
  if (!supabase) {
    return {
      errorResponse: NextResponse.json(
        { error: "Supabase environment is not configured." },
        { status: 500 },
      ),
      supabase: null,
      user: null,
    };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      errorResponse: NextResponse.json({ error: "Authentication required." }, { status: 401 }),
      supabase: null,
      user: null,
    };
  }

  if (!isAdminJwtUser(user)) {
    return {
      errorResponse: NextResponse.json(
        { error: "Forbidden: admin privileges required." },
        { status: 403 },
      ),
      supabase: null,
      user: null,
    };
  }

  return {
    errorResponse: null,
    supabase,
    user,
  };
}
