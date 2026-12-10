"use client";

import { useEffect, useState } from "react";
import { Database } from "lucide-react";

interface HealthResponse {
  envOk: boolean;
  reachable: boolean;
  schemaReady: boolean;
  message?: string;
}

export function DevHealthBadge() {
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    let active = true;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HealthResponse | null) => {
        if (active && data) setHealth(data);
      })
      .catch(() => {
        if (active) {
          setHealth({
            envOk: false,
            reachable: false,
            schemaReady: false,
            message: "Health check unavailable",
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (process.env.NODE_ENV !== "development" || !health) {
    return null;
  }

  const toneClass =
    health.envOk && health.reachable && health.schemaReady
      ? "border-success/40 bg-white text-chocolate"
      : health.envOk && health.reachable
        ? "border-warning/60 bg-white text-chocolate"
        : "border-danger/40 bg-white text-danger";

  const dotClass =
    health.envOk && health.reachable && health.schemaReady
      ? "bg-success"
      : health.envOk && health.reachable
        ? "bg-warning"
        : "bg-danger";

  const label =
    health.envOk && health.reachable && health.schemaReady
      ? "Supabase: Ready"
      : health.envOk && health.reachable
        ? "Supabase: Reachable (run migration)"
        : health.envOk
          ? "Supabase: Unreachable"
          : "Supabase: Env missing";

  return (
    <div
      title={health.message}
      className={`fixed bottom-5 start-4 z-40 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-paw-soft ${toneClass}`}
    >
      <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden="true" />
      <Database className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
