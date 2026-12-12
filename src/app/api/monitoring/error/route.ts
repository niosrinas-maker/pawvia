import { NextRequest, NextResponse } from "next/server";
import { reportTelemetryEvent } from "@/lib/monitoring";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      message?: string;
      digest?: string;
      route?: string;
    };

    const safeMessage = (body.message ?? "Client error").slice(0, 240);
    await reportTelemetryEvent({
      level: "error",
      message: safeMessage,
      tags: {
        event: "client_error_boundary",
        name: (body.name ?? "Error").slice(0, 64),
        route: (body.route ?? "unknown").slice(0, 120),
      },
      extra: body.digest ? { digest: body.digest.slice(0, 64) } : undefined,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
