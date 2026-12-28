import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isOriginAllowed(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) return true;
  try {
    const parsedOrigin = new URL(originHeader).origin;
    const allowed = new Set<string>([request.nextUrl.origin]);
    const hostHeader = request.headers.get("host");
    if (hostHeader) {
      allowed.add(`${request.nextUrl.protocol || "http:"}//${hostHeader}`);
    }
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    if (siteUrl) {
      try {
        allowed.add(new URL(siteUrl).origin);
      } catch {
        // ignore invalid site url
      }
    }
    return allowed.has(parsedOrigin);
  } catch {
    return false;
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!isOriginAllowed(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) {
    return auth.errorResponse!;
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid batch id." }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc("admin_undo_import_batch", {
    p_batch_id: id,
  });

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to undo import batch." },
      { status: 400 },
    );
  }

  revalidateTag("catalog-counts", "max");
  revalidateTag("collection-counts", "max");

  return NextResponse.json(data);
}
