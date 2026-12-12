import type { NextRequest } from "next/server";
import { handleIncomingPaymentWebhook } from "@/lib/payments/webhook-handler";

/**
 * Payment gateway webhook handler.
 * SUPABASE_SERVICE_ROLE_KEY is used ONLY inside webhook processing per spec section 5.
 */
export async function POST(request: NextRequest) {
  return handleIncomingPaymentWebhook(request);
}
