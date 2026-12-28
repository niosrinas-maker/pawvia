import { createHash } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { bulkImportRequestSchema, IMPORT_MAX_FILE_BYTES } from "@/lib/admin/schemas";
import {
  computeBulkImportPlan,
  parseProductsCsv,
  type ImportIssue,
  type SkippedImportItem,
} from "@/lib/product-import";
import { getAuthorizedAdminClient } from "@/lib/supabase/admin-api";
import type { ProductWithVariants } from "@/types/db";

const MAX_REQUEST_BODY_BYTES = IMPORT_MAX_FILE_BYTES + 256 * 1024; // ~1.25 MB JSON wrapper

export type SkippedImportRow = SkippedImportItem;

function isOriginAllowed(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return true;
  }

  let parsedOrigin: string;
  try {
    parsedOrigin = new URL(originHeader).origin;
  } catch {
    return false;
  }

  const allowedOrigins = new Set<string>([request.nextUrl.origin]);
  const hostHeader = request.headers.get("host");
  if (hostHeader) {
    const proto = request.nextUrl.protocol || "http:";
    allowedOrigins.add(`${proto}//${hostHeader}`);
  }

  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (configuredSiteUrl) {
    try {
      allowedOrigins.add(new URL(configuredSiteUrl).origin);
    } catch {
      // ignore invalid env URL
    }
  }

  return allowedOrigins.has(parsedOrigin);
}

export async function POST(request: NextRequest) {
  if (!isOriginAllowed(request)) {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: [],
        errors: [{ path: "origin", message: "Cross-origin request rejected." }],
      },
      { status: 403 },
    );
  }

  const auth = await getAuthorizedAdminClient();
  if (auth.errorResponse || !auth.supabase) {
    return auth.errorResponse!;
  }

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: [],
        errors: [{ path: "headers", message: "Content-Type must be application/json." }],
      },
      { status: 415 },
    );
  }

  const contentLengthHeader = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_REQUEST_BODY_BYTES) {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: [],
        errors: [{ path: "body", message: "Request body exceeds maximum 1.25 MB size limit." }],
      },
      { status: 413 },
    );
  }

  const rawBody = await request.text().catch(() => "");
  if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BODY_BYTES) {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: [],
        errors: [{ path: "body", message: "Request body exceeds maximum 1.25 MB size limit." }],
      },
      { status: 413 },
    );
  }

  let bodyJson: unknown;
  try {
    bodyJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: [],
        errors: [{ path: "body", message: "Malformed JSON request body." }],
      },
      { status: 400 },
    );
  }

  const reqParsed = bulkImportRequestSchema.safeParse(bodyJson);
  if (!reqParsed.success) {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: [],
        errors: [
          {
            path: "body",
            message: reqParsed.error.issues[0]?.message ?? "Invalid bulk import payload.",
          },
        ],
      },
      { status: 400 },
    );
  }

  const {
    csvText,
    mode,
    stockMode,
    updateExistingDrafts,
    overwriteConflicts,
    dryRun,
    reviewedRisky,
    fileName,
  } = reqParsed.data;

  const csvResult = parseProductsCsv(csvText, { mode });
  const collectedErrors: ImportIssue[] = [
    ...csvResult.errors,
    ...csvResult.groups.flatMap((g) => g.errors),
  ];
  const collectedWarnings: ImportIssue[] = [
    ...csvResult.warnings,
    ...csvResult.groups.flatMap((g) => g.warnings),
  ];

  if (collectedErrors.length > 0) {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: [],
        warnings: collectedWarnings,
        errors: collectedErrors,
      },
      { status: 400 },
    );
  }

  const candidateSlugs = csvResult.groups.map((g) => g.slug);
  const { data: existingProductsRaw, error: existingProdErr } = await auth.supabase
    .from("products")
    .select("*, product_variants(*)")
    .in("slug", candidateSlugs);

  if (existingProdErr) {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: [],
        errors: [{ path: "database", message: existingProdErr.message }],
      },
      { status: 500 },
    );
  }

  const existingProducts = (existingProductsRaw ?? []) as unknown as ProductWithVariants[];
  let existingVariantSkus: Array<{ sku: string; product_id: string }> = [];

  if (mode !== "update_prices_stock") {
    const candidateSkus = csvResult.groups.flatMap((g) => g.variants.map((v) => v.sku));
    if (candidateSkus.length > 0) {
      const { data: existingVariantsRaw, error: existingVarErr } = await auth.supabase
        .from("product_variants")
        .select("sku, product_id")
        .in("sku", candidateSkus);

      if (existingVarErr) {
        return NextResponse.json(
          {
            created_products: 0,
            created_variants: 0,
            skipped_rows: [],
            errors: [{ path: "database", message: existingVarErr.message }],
          },
          { status: 500 },
        );
      }
      existingVariantSkus = (existingVariantsRaw ?? []) as Array<{
        sku: string;
        product_id: string;
      }>;
    }
  }

  const plan = computeBulkImportPlan({
    parsedCsv: csvResult,
    existingProducts,
    existingVariantSkus,
    mode,
    stockMode,
    updateExistingDrafts,
    overwriteConflicts,
  });

  if (plan.errors.length > 0) {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: plan.skippedRows,
        diff_rows: plan.diffRows,
        risky_flags: plan.riskyFlags,
        conflicts: plan.conflicts,
        warnings: collectedWarnings,
        errors: plan.errors,
      },
      { status: 400 },
    );
  }

  if (dryRun) {
    return NextResponse.json({
      dryRun: true,
      mode,
      stockMode,
      actionable_count: plan.actionablePayloads.length,
      diff_rows: plan.diffRows,
      risky_flags: plan.riskyFlags,
      conflicts: plan.conflicts,
      skipped_rows: plan.skippedRows,
      warnings: collectedWarnings,
      errors: [],
    });
  }

  if (plan.riskyFlags.length > 0 && !reviewedRisky) {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: plan.skippedRows,
        diff_rows: plan.diffRows,
        risky_flags: plan.riskyFlags,
        conflicts: plan.conflicts,
        errors: [
          {
            path: "review",
            message: 'Risky changes flagged — please review and tick "I reviewed these changes".',
          },
        ],
      },
      { status: 400 },
    );
  }

  if (plan.actionablePayloads.length === 0) {
    return NextResponse.json({
      created_products: 0,
      updated_products: 0,
      created_variants: 0,
      updated_variants: 0,
      skipped_rows: plan.skippedRows,
      diff_rows: plan.diffRows,
      risky_flags: plan.riskyFlags,
      conflicts: plan.conflicts,
      errors: [],
    });
  }

  const fileSha256 = createHash("sha256").update(csvText, "utf8").digest("hex");

  const rpcPayload = {
    mode,
    stock_mode: stockMode,
    update_existing_drafts: updateExistingDrafts,
    overwrite_conflicts: overwriteConflicts,
    file_name: fileName ?? null,
    file_sha256: fileSha256,
    products: plan.actionablePayloads,
  };

  const { data: rpcResult, error: rpcError } = await auth.supabase.rpc(
    "admin_bulk_import_products",
    { payload: rpcPayload },
  );

  if (rpcError || !rpcResult) {
    return NextResponse.json(
      {
        created_products: 0,
        created_variants: 0,
        skipped_rows: plan.skippedRows,
        errors: [
          {
            path: "database",
            message: rpcError?.message ?? "Bulk import transaction failed and rolled back.",
          },
        ],
      },
      { status: 400 },
    );
  }

  revalidateTag("catalog-counts", "max");
  revalidateTag("collection-counts", "max");

  return NextResponse.json({
    batch_id: rpcResult.batch_id ?? null,
    created_products: rpcResult.created_products ?? 0,
    updated_products: rpcResult.updated_products ?? 0,
    created_variants: rpcResult.created_variants ?? 0,
    updated_variants: rpcResult.updated_variants ?? 0,
    skipped_rows: plan.skippedRows,
    conflicts: plan.conflicts,
    diff_rows: plan.diffRows,
    risky_flags: plan.riskyFlags,
    errors: [],
    results: rpcResult.results ?? [],
  });
}
