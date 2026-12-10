"use client";

import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { formatKWD } from "@/lib/format/currency";
import type { AdminCustomerSummaryRow } from "@/types/db";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

export function CustomersClient({
  initialCustomers,
}: {
  initialCustomers: AdminCustomerSummaryRow[];
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    if (!query.trim()) return initialCustomers;
    const q = query.trim().toLowerCase();
    return initialCustomers.filter(
      (c) =>
        c.customer_name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q),
    );
  }, [initialCustomers, query]);

  const handleExportCsv = () => {
    const header = [
      "Name",
      "Phone",
      "Email",
      "VIP",
      "Orders",
      "Total Spent (KWD)",
      "Last Order",
      "Pets",
    ];
    const rows = filtered.map((c) => {
      const isVip = Number(c.total_spent_kwd) >= 25 || c.order_count >= 3;
      const pets = (c.pets ?? []).map((p) => `${p.name} (${p.species})`).join("; ");
      return [
        c.customer_name,
        c.phone,
        c.email ?? "",
        isVip ? "VIP" : "Standard",
        String(c.order_count),
        Number(c.total_spent_kwd).toFixed(3),
        c.last_order_at ?? "",
        pets,
      ]
        .map((cell) => `"${cell.replace(/"/g, '""')}"`)
        .join(",");
    });

    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pawvia-customers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-chocolate">Customers CRM</h1>
          <p className="text-sm text-chocolate-soft">
            Order frequency, Kuwait spend totals, VIP tags, and linked pet profiles.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={handleExportCsv}>
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Export CSV</span>
        </Button>
      </div>

      <div className="rounded-[20px] border border-chocolate/10 bg-white p-4 shadow-paw-soft">
        <div className="relative max-w-md">
          <Search
            className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-chocolate-soft"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by customer name, phone, or email..."
            className="w-full rounded-full border border-chocolate/15 bg-cream py-2 ps-10 pe-4 text-sm text-chocolate"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[24px] border border-chocolate/10 bg-white p-8 text-center text-sm text-chocolate-soft shadow-paw-soft">
          No customer records found yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[24px] border border-chocolate/10 bg-white p-4 shadow-paw-soft">
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-b border-chocolate/10 text-xs uppercase text-chocolate-soft">
                <th className="py-3 pe-4 text-start">Customer</th>
                <th className="py-3 pe-4 text-start">Status</th>
                <th className="py-3 pe-4 text-start">Orders</th>
                <th className="py-3 pe-4 text-start">Total Spent</th>
                <th className="py-3 pe-4 text-start">Last Order</th>
                <th className="py-3 text-start">Pets</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-chocolate/8">
              {filtered.map((c) => {
                const isVip = Number(c.total_spent_kwd) >= 25 || c.order_count >= 3;
                return (
                  <tr key={c.customer_key}>
                    <td className="py-3 pe-4">
                      <p className="font-bold text-chocolate">{c.customer_name}</p>
                      <p className="text-xs text-chocolate-soft">
                        {c.phone} {c.email ? `· ${c.email}` : ""}
                      </p>
                    </td>
                    <td className="py-3 pe-4">
                      <Badge variant={isVip ? "bestseller" : "neutral"}>
                        {isVip ? "VIP" : "Standard"}
                      </Badge>
                    </td>
                    <td className="py-3 pe-4 font-semibold">{c.order_count}</td>
                    <td className="py-3 pe-4 font-bold text-chocolate">
                      {formatKWD(c.total_spent_kwd, "en")}
                    </td>
                    <td className="py-3 pe-4 text-xs text-chocolate-soft">
                      {c.last_order_at
                        ? new Date(c.last_order_at).toLocaleDateString("en-KW")
                        : "—"}
                    </td>
                    <td className="py-3 text-xs text-chocolate-soft">
                      {(c.pets ?? []).length > 0
                        ? c.pets
                            .map(
                              (p) =>
                                `${p.name} (${p.species}${
                                  p.recommended_size ? ` · ${p.recommended_size}` : ""
                                })`,
                            )
                            .join(", ")
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
