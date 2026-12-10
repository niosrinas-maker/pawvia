import { NextResponse } from "next/server";
import { validatePublicEnv } from "@/lib/env";
import { createPublicServerClient } from "@/lib/supabase/server";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ status: "ok" }, { status: 404 });
  }

  const envCheck = validatePublicEnv();
  if (!envCheck.ok || !envCheck.data) {
    return NextResponse.json({
      envOk: false,
      reachable: false,
      schemaReady: false,
      issues: envCheck.issues,
    });
  }

  const supabase = createPublicServerClient();
  if (!supabase) {
    return NextResponse.json({
      envOk: false,
      reachable: false,
      schemaReady: false,
      issues: [{ variable: "SUPABASE", message: "Client initialization failed" }],
    });
  }

  try {
    const { error } = await supabase
      .from("products")
      .select("id", { count: "exact", head: true });

    if (!error) {
      return NextResponse.json({
        envOk: true,
        reachable: true,
        schemaReady: true,
        message: "Connected to Supabase",
      });
    }

    // PostgREST responded (reachable), e.g., table not created yet (42P01 / PGRST205)
    const isMissingTable =
      error.code === "42P01" ||
      error.code === "PGRST205" ||
      error.message.toLowerCase().includes("could not find the table");

    return NextResponse.json({
      envOk: true,
      reachable: true,
      schemaReady: !isMissingTable,
      message: isMissingTable
        ? "Supabase reachable — run 0001_pawvia_core.sql migration"
        : error.message,
    });
  } catch (err) {
    return NextResponse.json({
      envOk: true,
      reachable: false,
      schemaReady: false,
      message: err instanceof Error ? err.message : "Network error reaching Supabase",
    });
  }
}
