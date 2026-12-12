import type { NextRequest } from "next/server";
import type { PaymentMethod } from "@/types/db";

export interface CreateChargeInput {
  orderId: string;
  orderNumber: string;
  publicToken?: string;
  amountKwd: number;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  paymentMethod: Extract<PaymentMethod, "knet" | "apple_pay" | "card">;
  locale: string;
  siteUrl: string;
}

export interface CreateChargeResult {
  redirectUrl: string;
  gatewayRef: string;
  provider: "mock" | "tap" | "myfatoorah";
}

export interface VerifiedWebhookEvent {
  verified: boolean;
  orderNumber: string;
  gatewayOrderId: string;
  gatewayRef: string;
  amountKwd: number | null;
  currency: string | null;
  status: "paid" | "failed" | "pending";
  reason?: string;
  rawEvent?: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly name: "mock" | "tap" | "myfatoorah";
  createCharge(input: CreateChargeInput): Promise<CreateChargeResult>;
  verifyWebhook(request: NextRequest, rawBody: string): Promise<VerifiedWebhookEvent>;
}
