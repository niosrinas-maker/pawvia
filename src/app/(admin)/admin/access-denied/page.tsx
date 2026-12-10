"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PawviaWordmark } from "@/components/ui/PawviaWordmark";

export default function AdminAccessDeniedPage() {
  const router = useRouter();

  const handleSignOut = async () => {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-[24px] border border-danger/20 bg-white p-8 text-center shadow-paw-elevated">
        <div className="flex justify-center">
          <PawviaWordmark />
        </div>
        <div className="mx-auto mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-bold text-chocolate">Access Denied</h1>
        <p className="mt-2 text-sm text-chocolate-soft">
          This account does not have the <code className="font-mono font-bold">admin</code> role
          in Supabase <code className="font-mono font-bold">app_metadata</code>.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <Button variant="primary" onClick={handleSignOut}>
            Sign Out & Switch Account
          </Button>
          <Link
            href="/en"
            className="inline-flex h-11 items-center justify-center rounded-full bg-peach px-6 text-sm font-semibold text-chocolate hover:bg-blush/40"
          >
            Back to Storefront
          </Link>
        </div>
      </div>
    </main>
  );
}
