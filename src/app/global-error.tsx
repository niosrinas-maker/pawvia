"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    void fetch("/api/monitoring/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: error.name,
        message: error.message,
        digest: error.digest,
        route: typeof window !== "undefined" ? window.location.pathname : "global",
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[#FFF9F3] p-6 text-[#4A271B]">
        <div className="max-w-md rounded-[24px] border border-[#4A271B]/15 bg-white p-8 text-center shadow-lg">
          <h1 className="text-2xl font-bold">Something went wrong</h1>
          <p className="mt-2 text-sm text-[#7A5547]">
            Our team has been notified. Please try reloading this step.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-[#4A271B] px-6 text-sm font-bold text-[#FFF9F3]"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
