import type { CSSProperties, ReactNode } from "react";
import type { Metadata } from "next";
import { Fredoka, Nunito } from "next/font/google";
import { AdminIntlProvider } from "@/components/admin/AdminIntlProvider";
import { ToastViewport } from "@/components/ui/Toast";
import "@/app/globals.css";

const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-fredoka",
  display: "swap",
});

const nunito = Nunito({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-nunito",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pawvia Admin",
  description: "Pawvia store management console",
};

export default function AdminRootLayout({ children }: { children: ReactNode }) {
  const fontVars = {
    "--font-locale-display": "var(--font-fredoka)",
    "--font-locale-body": "var(--font-nunito)",
    "--font-locale-script": "var(--font-fredoka)",
  } as CSSProperties;

  return (
    <html
      lang="en"
      dir="ltr"
      data-scroll-behavior="smooth"
      className={`${fredoka.variable} ${nunito.variable}`}
      style={fontVars}
    >
      <body className="min-h-screen bg-cream text-chocolate antialiased">
        <AdminIntlProvider>{children}</AdminIntlProvider>
        <ToastViewport />
      </body>
    </html>
  );
}
