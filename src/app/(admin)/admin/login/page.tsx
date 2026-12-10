"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormFields";
import { PawviaWordmark } from "@/components/ui/PawviaWordmark";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { ok?: boolean; isAdmin?: boolean; error?: string };

      if (!res.ok) {
        setError(data.error ?? "Sign-in failed.");
        return;
      }

      if (!data.isAdmin) {
        router.push("/admin/access-denied");
        return;
      }

      router.push("/admin");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-paw-pattern px-4 py-12">
      <div className="w-full max-w-md rounded-[24px] border border-chocolate/10 bg-white p-8 shadow-paw-elevated">
        <div className="flex flex-col items-center text-center">
          <PawviaWordmark size="lg" />
          <div className="mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-peach text-blush-deep">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold text-chocolate">
            Pawvia Admin Sign In
          </h1>
          <p className="mt-1 text-sm text-chocolate-soft">
            Authorized store owners only.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <Input
            id="admin-email"
            type="email"
            required
            autoComplete="email"
            label="Admin Email"
            placeholder="owner@pawvia.kw"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            id="admin-password"
            type="password"
            required
            autoComplete="current-password"
            label="Password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {error && (
            <p className="rounded-[12px] bg-danger/10 px-3.5 py-2.5 text-xs font-semibold text-danger">
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full">
            Sign In to Admin
          </Button>
        </form>
      </div>
    </main>
  );
}
