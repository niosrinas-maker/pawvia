import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { STORE_CONFIG } from "@/lib/config";
import { DEFAULT_STORE_SETTINGS } from "@/lib/settings-defaults";
import {
  formatExpressCutoffTime,
  formatGovernorateExpressEta,
  parseExpressCutoffTime,
} from "@/lib/format/shipping";
import {
  countOrderItemsReferencingProduct,
  evaluateDraftDeleteGuard,
  formatDraftDeleteConflictMessage,
} from "@/lib/admin/product-delete";
import { summarizeAdminProductCounts } from "@/lib/admin/product-counts";
import { getAdminProductCount } from "@/lib/supabase/admin";

const mockGetAuthorizedAdminClient = vi.fn();
vi.mock("@/lib/supabase/admin-api", () => ({
  getAuthorizedAdminClient: () => mockGetAuthorizedAdminClient(),
}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
}));

describe("QA Polish Prompt A — shipping cutoff single source of truth", () => {
  it("aligns DEFAULT_STORE_SETTINGS express cutoff and fee with STORE_CONFIG", () => {
    expect(DEFAULT_STORE_SETTINGS.express.cutoff_time).toBe(
      `${String(STORE_CONFIG.expressCutoffHourKuwait).padStart(2, "0")}:00`,
    );
    expect(DEFAULT_STORE_SETTINGS.express.cutoff_time).toBe("16:00");
    expect(DEFAULT_STORE_SETTINGS.express.fee_kwd).toBe(STORE_CONFIG.expressDeliveryFeeKwd);
  });

  it("parses valid HH:MM cutoff strings and falls back to 4:00 PM AST on invalid values", () => {
    expect(parseExpressCutoffTime("16:00")).toEqual({ hour24: 16, minute: 0, hhmm: "16:00" });
    expect(parseExpressCutoffTime("17:30")).toEqual({ hour24: 17, minute: 30, hhmm: "17:30" });
    expect(parseExpressCutoffTime("invalid")).toEqual({ hour24: 16, minute: 0, hhmm: "16:00" });
    expect(parseExpressCutoffTime("25:99")).toEqual({ hour24: 16, minute: 0, hhmm: "16:00" });
    expect(parseExpressCutoffTime(undefined)).toEqual({ hour24: 16, minute: 0, hhmm: "16:00" });
  });

  it("formats EN and AR cutoff times consistently in full and short forms", () => {
    expect(formatExpressCutoffTime("16:00", "en")).toBe("4:00 PM AST");
    expect(formatExpressCutoffTime("16:00", "ar")).toBe("4:00 مساءً بتوقيت الكويت");
    expect(formatExpressCutoffTime("16:00", "en", { short: true })).toBe("4 PM AST");
    expect(formatExpressCutoffTime("16:00", "ar", { short: true })).toBe("4 عصراً");
    expect(formatExpressCutoffTime("17:00", "en")).toBe("5:00 PM AST");
    expect(formatExpressCutoffTime("17:00", "ar", { short: true })).toBe("5 مساءً");
    expect(formatExpressCutoffTime("16:30", "en", { short: true })).toBe("4:30 PM AST");
    expect(formatExpressCutoffTime("16:30", "ar", { short: true })).toBe("4:30 عصراً");
  });

  it("updates all 6 governorate express ETA rows to match active cutoff in EN and AR", () => {
    expect(STORE_CONFIG.governorateEtas).toHaveLength(6);

    for (const gov of STORE_CONFIG.governorateEtas) {
      expect(formatGovernorateExpressEta(gov, "16:00", "en")).toContain("before 4 PM AST");
      expect(formatGovernorateExpressEta(gov, "16:00", "ar")).toContain("قبل 4 عصراً");
      expect(formatGovernorateExpressEta(gov, "17:00", "en")).toContain("before 5 PM AST");
      expect(formatGovernorateExpressEta(gov, "17:00", "ar")).toContain("قبل 5 مساءً");
    }
  });
});

describe("QA Polish Prompt A — guarded Draft permanent delete", () => {
  it("blocks permanent deletion for active products with 409", () => {
    const result = evaluateDraftDeleteGuard(
      { id: "prod-1", is_active: true },
      { referencingOrderCount: 0, referencingSubscriptionCount: 0 },
    );
    expect(result.canDelete).toBe(false);
    expect(result.status).toBe(409);
    expect(result.reason).toMatch(/inactive Draft/i);
  });

  it("blocks permanent deletion when orders or subscriptions reference the draft", () => {
    const orderRef = evaluateDraftDeleteGuard(
      { id: "prod-draft", is_active: false },
      { referencingOrderCount: 1, referencingSubscriptionCount: 0 },
    );
    expect(orderRef.canDelete).toBe(false);
    expect(orderRef.status).toBe(409);
    expect(orderRef.reason).toBe(
      "Cannot permanently delete this draft because it is referenced by 1 order.",
    );

    const bothRefs = formatDraftDeleteConflictMessage({
      referencingOrderCount: 2,
      referencingSubscriptionCount: 3,
    });
    expect(bothRefs).toBe(
      "Cannot permanently delete this draft because it is referenced by 2 orders and 3 subscriptions.",
    );
  });

  it("allows permanent deletion strictly for unreferenced inactive drafts", () => {
    const result = evaluateDraftDeleteGuard(
      { id: "prod-draft-safe", is_active: false },
      { referencingOrderCount: 0, referencingSubscriptionCount: 0 },
    );
    expect(result).toEqual({
      canDelete: true,
      status: 200,
      reason: null,
    });
  });

  it("detects order JSONB line references by either product_id or variant_id", () => {
    const orders = [
      { items: [{ product_id: "other-prod", variant_id: "other-var" }] },
      { items: [{ product_id: "target-prod", variant_id: "unrelated-var" }] },
      { items: [{ product_id: "legacy-prod", variant_id: "target-var-2" }] },
      { items: null },
    ];
    expect(
      countOrderItemsReferencingProduct(orders, "target-prod", ["target-var-1", "target-var-2"]),
    ).toBe(2);
    expect(countOrderItemsReferencingProduct(orders, "safe-prod", ["safe-var"])).toBe(0);
  });
});

describe("QA Polish Prompt A — admin product count consistency", () => {
  it("computes all, drafts, and active counts consistently with total DB count", async () => {
    const sampleProducts = [
      ...Array.from({ length: 12 }, () => ({ is_active: true })),
      { is_active: false },
    ];

    const summary = summarizeAdminProductCounts(sampleProducts);
    expect(summary).toEqual({ all: 13, drafts: 1, active: 12 });
    expect(summary.all).toBe(summary.drafts + summary.active);

    const selectMock = vi.fn().mockResolvedValue({ count: sampleProducts.length, error: null });
    const mockSupabase = {
      from: vi.fn().mockReturnValue({ select: selectMock }),
    };

    const sidebarCount = await getAdminProductCount(mockSupabase);
    expect(mockSupabase.from).toHaveBeenCalledWith("products");
    expect(selectMock).toHaveBeenCalledWith("id", { count: "exact", head: true });
    expect(sidebarCount).toBe(summary.all);
  });

  it("returns 0 gracefully when count query errors", async () => {
    const mockSupabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue({ count: null, error: { message: "boom" } }),
      }),
    };
    expect(await getAdminProductCount(mockSupabase)).toBe(0);
  });
});

describe("DELETE /api/admin/products/[id]?permanent=true — atomic guard", () => {
  it("serializes JSONB .contains() filters as strings, avoids head:true, deletes atomically with is_active=false, and returns 409 if raced", async () => {
    const { DELETE } = await import("@/app/api/admin/products/[id]/route");

    const buildDeleteChain = (deletedRow: { id: string } | null) => {
      const chain = {
        eq: vi.fn(),
        select: vi.fn(),
        maybeSingle: vi.fn().mockResolvedValue({ data: deletedRow, error: null }),
      };
      chain.eq.mockReturnValue(chain);
      chain.select.mockReturnValue(chain);
      return chain;
    };

    const runScenario = async (
      deletedRow: { id: string } | null,
      refQueryResult: {
        table: "orders" | "subscriptions";
        error: { message: string; code?: string; details?: string; hint?: string };
      } | null = null,
    ) => {
      const deletedTables: string[] = [];
      const refCalls: Array<{
        table: string;
        selectArgs: unknown[];
        containsArgs: unknown[];
        limitArg: unknown;
      }> = [];
      const deleteChain = buildDeleteChain(deletedRow);
      const storageList = vi.fn().mockResolvedValue({ data: [] });

      const mockSupabase = {
        from: vi.fn((table: string) => {
          if (table === "products") {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: "draft-1",
                      is_active: false,
                      product_variants: [{ id: "var-1" }],
                    },
                    error: null,
                  }),
                }),
              }),
              delete: () => {
                deletedTables.push(table);
                return deleteChain;
              },
            };
          }
          if (table === "orders" || table === "subscriptions") {
            return {
              select: (...selectArgs: unknown[]) => ({
                contains: (...containsArgs: unknown[]) => ({
                  limit: (limitArg: unknown) => {
                    refCalls.push({ table, selectArgs, containsArgs, limitArg });
                    if (refQueryResult && refQueryResult.table === table) {
                      return Promise.resolve({
                        data: null,
                        count: null,
                        error: refQueryResult.error,
                      });
                    }
                    return Promise.resolve({ data: [], count: 0, error: null });
                  },
                }),
              }),
            };
          }
          return {
            delete: () => {
              deletedTables.push(table);
              return deleteChain;
            },
          };
        }),
        storage: {
          from: vi.fn(() => ({ list: storageList, remove: vi.fn() })),
        },
      };

      mockGetAuthorizedAdminClient.mockResolvedValue({
        errorResponse: null,
        supabase: mockSupabase,
        user: { id: "admin-1" },
      });

      const req = new NextRequest(
        "http://localhost/api/admin/products/draft-1?permanent=true",
        { method: "DELETE" },
      );
      const res = await DELETE(req, { params: Promise.resolve({ id: "draft-1" }) });
      const body = (await res.json()) as { error?: string };
      return { res, body, deletedTables, deleteChain, storageList, refCalls };
    };

    // Happy path: JSON string filters, no head:true, limit(1), single atomic DELETE on products
    const ok = await runScenario({ id: "draft-1" });
    expect(ok.res.status).toBe(200);
    expect(ok.deletedTables).toEqual(["products"]);
    expect(ok.deleteChain.eq).toHaveBeenCalledWith("id", "draft-1");
    expect(ok.deleteChain.eq).toHaveBeenCalledWith("is_active", false);
    expect(ok.storageList).toHaveBeenCalled();

    expect(ok.refCalls).toHaveLength(4);
    for (const call of ok.refCalls) {
      expect(call.selectArgs).toEqual(["id", { count: "exact" }]);
      expect(call.limitArg).toBe(1);
      expect(call.containsArgs[0]).toBe("items");
      expect(typeof call.containsArgs[1]).toBe("string");
      expect(() => JSON.parse(call.containsArgs[1] as string)).not.toThrow();
      const parsed = JSON.parse(call.containsArgs[1] as string) as Array<Record<string, string>>;
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed).toHaveLength(1);
    }

    // Concurrent activation race: maybeSingle returns null -> 409 and no storage cleanup
    const raced = await runScenario(null);
    expect(raced.res.status).toBe(409);
    expect(raced.deletedTables).toEqual(["products"]);
    expect(raced.storageList).not.toHaveBeenCalled();

    // Error fallback: empty error.message surfaces code (or Unknown database error) and logs context
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const codeFallback = await runScenario(
        { id: "draft-1" },
        { table: "orders", error: { message: "", code: "22P02" } },
      );
      expect(codeFallback.res.status).toBe(500);
      expect(codeFallback.body.error).toBe(
        "Could not verify order history before deletion: 22P02",
      );
      expect(codeFallback.deletedTables).toEqual([]);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "[admin/products/delete] reference check failed",
        expect.objectContaining({ table: "orders", code: "22P02", productId: "draft-1" }),
      );

      const unknownFallback = await runScenario(
        { id: "draft-1" },
        { table: "subscriptions", error: { message: "" } },
      );
      expect(unknownFallback.res.status).toBe(500);
      expect(unknownFallback.body.error).toBe(
        "Could not verify order history before deletion: Unknown database error",
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});
