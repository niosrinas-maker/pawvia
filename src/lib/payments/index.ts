import { MockPaymentProvider } from "@/lib/payments/mock";
import { MyFatoorahPaymentProvider } from "@/lib/payments/myfatoorah";
import { TapPaymentProvider } from "@/lib/payments/tap";
import type { PaymentProvider } from "@/lib/payments/types";

export function isLivePaymentConfigured(): boolean {
  const configured = (process.env.PAYMENT_PROVIDER ?? "mock").toLowerCase();
  return (
    (configured === "tap" && Boolean(process.env.TAP_SECRET_KEY)) ||
    (configured === "myfatoorah" && Boolean(process.env.MYFATOORAH_API_KEY))
  );
}

export function getPaymentProvider(): PaymentProvider {
  const configured = (process.env.PAYMENT_PROVIDER ?? "mock").toLowerCase();

  if (configured === "tap" && process.env.TAP_SECRET_KEY) {
    return new TapPaymentProvider();
  }
  if (configured === "myfatoorah" && process.env.MYFATOORAH_API_KEY) {
    return new MyFatoorahPaymentProvider();
  }

  return new MockPaymentProvider();
}
