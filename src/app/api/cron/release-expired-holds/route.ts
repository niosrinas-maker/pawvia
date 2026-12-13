import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { validatePublicEnv } from "@/lib/env";
import type { Database } from "@/types/db";

async function handleCron(request: NextRequest): Promise<NextResponse> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization")?.trim() ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!cronSecret || !token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tokBuf = Buffer.from(token);
  const expBuf = Buffer.from(cronSecret);

  if (
    tokBuf.length === 0 ||
    tokBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(tokBuf, expBuf)
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const envCheck = validatePublicEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!envCheck.ok || !envCheck.data || !serviceKey) {
    return NextResponse.json(
      { error: "Supabase service credentials not configured." },
      { status: 500 },
    );
  }

  const adminDb = createClient<Database>(envCheck.data.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let { data, error } = await adminDb.rpc("release_expired_holds");
  if (error?.code === "PGRST202") {
    const legacy = await adminDb.rpc("release_expired_order_holds");
    data = legacy.data;
    error = legacy.error;
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, ...(data ?? {}) });
}

export async function GET(request: NextRequest) {
  return handleCron(request);
}

export async function POST(request: NextRequest) {
  return handleCron(request);
}
