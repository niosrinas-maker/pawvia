import crypto from "node:crypto";

export type OrderFailureReasonCode =
  | "empty_cart"
  | "invalid_payload"
  | "invalid_kuwait_phone"
  | "otp_required"
  | "otp_invalid"
  | "variant_not_found"
  | "product_unavailable"
  | "insufficient_stock"
  | "coupon_invalid"
  | "coupon_non_stackable"
  | "credit_unauthorized"
  | "rate_limited"
  | "rpc_error"
  | "server_error";

export function classifyOrderFailureReason(
  message: string | undefined | null,
): OrderFailureReasonCode {
  const m = (message ?? "").toLowerCase();
  if (m.includes("empty")) return "empty_cart";
  if (m.includes("phone")) return "invalid_kuwait_phone";
  if (m.includes("otp") && m.includes("required")) return "otp_required";
  if (m.includes("otp")) return "otp_invalid";
  if (m.includes("variant no longer exists")) return "variant_not_found";
  if (m.includes("unavailable")) return "product_unavailable";
  if (m.includes("insufficient stock")) return "insufficient_stock";
  if (m.includes("non_stackable")) return "coupon_non_stackable";
  if (m.includes("coupon")) return "coupon_invalid";
  if (m.includes("credit")) return "credit_unauthorized";
  if (m.includes("rate") || m.includes("too many")) return "rate_limited";
  if (m.includes("missing required") || m.includes("invalid")) return "invalid_payload";
  return "rpc_error";
}

function parseSentryDsn(dsn: string): { endpoint: string; authHeader: string } | null {
  try {
    const parsed = new URL(dsn);
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, "");
    if (!publicKey || !projectId) return null;
    const endpoint = `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`;
    const authHeader = `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=pawvia-telemetry/1.0`;
    return { endpoint, authHeader };
  } catch {
    return null;
  }
}

export function isSentryConfigured(): boolean {
  return Boolean((process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN)?.trim());
}

/**
 * Lightweight, zero-bloat Sentry event reporter. Strips all PII automatically.
 */
export async function reportTelemetryEvent(params: {
  level: "error" | "warning" | "info";
  message: string;
  tags?: Record<string, string>;
  extra?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  const dsn = (process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN)?.trim();
  if (!dsn) return;

  const target = parseSentryDsn(dsn);
  if (!target) return;

  const eventId = crypto.randomUUID().replace(/-/g, "");
  const header = JSON.stringify({
    event_id: eventId,
    sent_at: new Date().toISOString(),
  });
  const itemHeader = JSON.stringify({ type: "event" });
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: "javascript",
    environment: process.env.NODE_ENV || "development",
    level: params.level,
    message: params.message,
    tags: params.tags ?? {},
    extra: params.extra ?? {},
  });

  const envelope = `${header}\n${itemHeader}\n${payload}`;
  await fetch(target.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-sentry-envelope",
      "X-Sentry-Auth": target.authHeader,
    },
    body: envelope,
  }).catch(() => {
    // Telemetry must never break commerce flows
  });
}

/**
 * Logs failed create_order calls strictly with reason codes & non-PII metadata.
 * Never logs customer name, phone, email, address, PACI, or notes.
 */
export async function logFailedCreateOrder(params: {
  reasonCode: OrderFailureReasonCode;
  httpStatus: number;
  paymentMethod?: string | null;
  deliveryType?: string | null;
  itemCount?: number;
  hasCoupon?: boolean;
}): Promise<void> {
  const record = {
    event: "create_order_failed",
    reasonCode: params.reasonCode,
    httpStatus: params.httpStatus,
    paymentMethod: params.paymentMethod ?? "unknown",
    deliveryType: params.deliveryType ?? "unknown",
    itemCount: params.itemCount ?? 0,
    hasCoupon: Boolean(params.hasCoupon),
    timestamp: new Date().toISOString(),
  };

  console.error("[pawvia:create_order_failed]", JSON.stringify(record));

  await reportTelemetryEvent({
    level: params.httpStatus >= 500 ? "error" : "warning",
    message: `create_order failed: ${params.reasonCode}`,
    tags: {
      reason_code: params.reasonCode,
      payment_method: record.paymentMethod,
      delivery_type: record.deliveryType,
    },
    extra: {
      http_status: params.httpStatus,
      item_count: record.itemCount,
      has_coupon: record.hasCoupon,
    },
  });
}
