import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";

/**
 * Synchronous Server Component supplying ONLY the English `next-intl` namespaces
 * consumed by shared storefront components rendered inside `/admin`
 * (currently `ProductShowcase` via `AnimationStudioPanel`: `"pdp"` and `"common"`).
 */
const ADMIN_MESSAGES = {
  pdp: enMessages.pdp,
  common: enMessages.common,
};

export function AdminIntlProvider({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" timeZone="Asia/Kuwait" messages={ADMIN_MESSAGES}>
      {children}
    </NextIntlClientProvider>
  );
}
