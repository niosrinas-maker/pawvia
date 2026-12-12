import { MockPaymentProvider } from "@/lib/payments/mock";
import { MyFatoorahPaymentProvider } from "@/lib/payments/myfatoorah";
import { TapPaymentProvider } from "@/lib/payments/tap";
import type { PaymentProvider } from "@/lib/payments/types";

export function getPaymentProviderName(): "tap" | "myfatoorah" | "mock" {
  const configured = (process.env.PAYMENT_PROVIDER ?? "mock").trim().toLowerCase();
  if (configured === "tap") return "tap";
  if (configured === "myfatoorah") return "myfatoorah";
  return "mock";
}

export function isLivePaymentConfigured(): boolean {
  const configured = getPaymentProviderName();
  return (
    (configured === "tap" && Boolean(process.env.TAP_SECRET_KEY?.trim())) ||
    (configured === "myfatoorah" && Boolean(process.env.MYFATOORAH_API_KEY?.trim()))
  );
}

/**
 * In production, mock gateway and unconfigured online gateways are hard-blocked.
 */
export function isProductionMockBlocked(): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  return !isLivePaymentConfigured();
}

export function areOnlinePaymentsAvailable(): boolean {
  return !isProductionMockBlocked();
}

export function getPaymentProvider(): PaymentProvider {
  const configured = getPaymentProviderName();

  if (configured === "tap" && process.env.TAP_SECRET_KEY?.trim()) {
    return new TapPaymentProvider();
  }
  if (configured === "myfatoorah" && process.env.MYFATOORAH_API_KEY?.trim()) {
    return new MyFatoorahPaymentProvider();
  }

  return new MockPaymentProvider();
}
