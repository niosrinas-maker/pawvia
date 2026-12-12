"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export function ReleaseExpiredHoldsButton() {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const handleRelease = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/orders/release-expired", {
        method: "POST",
      });
      const data = (await res.json()) as { releasedCount?: number; error?: string };
      if (!res.ok) {
        toast(data.error ?? "Failed to release expired holds.", "error");
        return;
      }
      const count = Number(data.releasedCount ?? 0);
      toast(
        count > 0
          ? `Released ${count} expired unpaid order hold(s) and restored stock.`
          : "No expired unpaid holds found.",
      );
      router.refresh();
    } catch {
      toast("Network error releasing expired holds.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      loading={busy}
      onClick={() => void handleRelease()}
    >
      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Release Expired Holds</span>
    </Button>
  );
}
