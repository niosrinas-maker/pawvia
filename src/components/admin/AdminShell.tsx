"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Package,
  Repeat,
  Settings,
  ShoppingBag,
  Sparkles,
  Ticket,
  Users,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { PawviaWordmark } from "@/components/ui/PawviaWordmark";

interface AdminShellProps {
  adminEmail: string;
  lowStockCount: number;
  productCount?: number;
  children: ReactNode;
}

const NAV_ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/products", label: "Products", icon: Package, exact: false },
  { href: "/admin/orders", label: "Orders", icon: ShoppingBag, exact: false },
  { href: "/admin/subscriptions", label: "Subscriptions", icon: Repeat, exact: false },
  { href: "/admin/collections", label: "Collections", icon: Layers, exact: false },
  { href: "/admin/tips", label: "Pet Tips", icon: Sparkles, exact: false },
  { href: "/admin/customers", label: "Customers", icon: Users, exact: false },
  { href: "/admin/coupons", label: "Coupons", icon: Ticket, exact: false },
  { href: "/admin/reviews", label: "Reviews", icon: MessageSquare, exact: false },
  { href: "/admin/banners", label: "Banners", icon: ImageIcon, exact: false },
  { href: "/admin/care", label: "Care Corner", icon: BookOpen, exact: false },
  { href: "/admin/settings", label: "Settings", icon: Settings, exact: false },
] as const;

export function AdminShell({ adminEmail, lowStockCount, productCount, children }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = async () => {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-cream text-chocolate">
      <div className="flex min-h-screen flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col border-e border-chocolate/10 bg-white p-5 print:hidden lg:flex">
          <div className="flex items-center justify-between">
            <Link href="/admin">
              <PawviaWordmark size="sm" />
            </Link>
            <span className="rounded-full bg-peach px-2.5 py-0.5 text-[11px] font-bold text-berry">
              Admin
            </span>
          </div>

          <nav aria-label="Admin navigation" className="mt-7 flex flex-1 flex-col gap-1.5">
            {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
              const active = exact ? pathname === href : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "flex items-center justify-between rounded-full px-4 py-2.5 text-sm font-bold transition-colors",
                    active
                      ? "bg-chocolate text-cream shadow-paw-soft"
                      : "text-chocolate hover:bg-peach/70",
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{label}</span>
                  </span>
                  {href === "/admin/products" && (typeof productCount === "number" || lowStockCount > 0) && (
                    <span className="flex shrink-0 items-center gap-1.5">
                      {lowStockCount > 0 && (
                        <span
                          title={`${lowStockCount} low-stock variant${lowStockCount === 1 ? "" : "s"}`}
                          aria-label={`${lowStockCount} low-stock variant${lowStockCount === 1 ? "" : "s"}`}
                          className="h-2 w-2 rounded-full bg-warning"
                        />
                      )}
                      {typeof productCount === "number" && (
                        <span
                          data-testid="admin-sidebar-products-count"
                          title={`${productCount} total product${productCount === 1 ? "" : "s"}`}
                          aria-label={`${productCount} total product${productCount === 1 ? "" : "s"}`}
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-bold",
                            active ? "bg-blush text-chocolate" : "bg-peach text-chocolate",
                          )}
                        >
                          {productCount}
                        </span>
                      )}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="mt-6 space-y-2 border-t border-chocolate/10 pt-4">
            <p className="truncate px-2 text-xs font-medium text-chocolate-soft">{adminEmail}</p>
            <Link
              href="/en"
              className="flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold text-chocolate hover:bg-peach"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View Storefront</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold text-danger hover:bg-danger/10 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Mobile Top Header */}
        <header className="flex items-center justify-between border-b border-chocolate/10 bg-white px-4 py-3 print:hidden lg:hidden">
          <Link href="/admin" className="flex items-center gap-2">
            <PawviaWordmark size="sm" />
            <span className="rounded-full bg-peach px-2 py-0.5 text-[10px] font-bold text-berry">
              Admin
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/en"
              className="inline-flex min-h-11 items-center rounded-full bg-peach px-3.5 py-2 text-xs font-bold text-chocolate"
            >
              Store
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-peach/70 text-danger cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="min-w-0 flex-1 overflow-x-clip px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile admin navigation"
        className="fixed bottom-0 inset-x-0 z-40 flex gap-1 overflow-x-auto border-t border-chocolate/10 bg-white/95 px-2 py-1.5 backdrop-blur-md no-scrollbar print:hidden lg:hidden"
      >
        {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
          const active = exact ? pathname === href : pathname.startsWith(href);
          return (
            <Link
                key={href}
                href={href}
                className={cn(
                  "relative flex min-h-11 min-w-[68px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-bold",
                  active ? "text-berry" : "text-chocolate-soft",
                )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="truncate max-w-full px-0.5">{label}</span>
              {href === "/admin/products" && typeof productCount === "number" && (
                <span
                  title={`${productCount} total product${productCount === 1 ? "" : "s"}`}
                  className="absolute top-0.5 end-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-peach px-1 text-[9px] font-bold text-chocolate"
                >
                  {productCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
