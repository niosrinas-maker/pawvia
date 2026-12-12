import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND_NAME_AR, STORE_CONFIG } from "@/lib/config";
import { isLivePaymentConfigured } from "@/lib/payments";

const BANNED_AR_TERMS = [
  "حمّالة صدر",
  "حمالة صدر",
  "مربي الحيوانات",
  "أعشاش",
  "قلنسوة",
  "تعليقة بصمة",
  "أطقم الحمّالات",
];

function collectScannedFiles(): string[] {
  const root = process.cwd();
  const candidates: string[] = [
    path.join(root, "src", "messages", "ar.json"),
    path.join(root, "src", "messages", "en.json"),
    path.join(root, "src", "lib", "demo-data.ts"),
    path.join(root, "src", "lib", "supabase", "care.ts"),
  ];

  const migrationsDir = path.join(root, "supabase", "migrations");
  if (existsSync(migrationsDir)) {
    for (const file of readdirSync(migrationsDir)) {
      if (file.endsWith(".sql")) {
        candidates.push(path.join(migrationsDir, file));
      }
    }
  }

  const legalDir = path.join(root, "src", "content", "legal");
  if (existsSync(legalDir)) {
    for (const file of readdirSync(legalDir)) {
      if (file.endsWith(".md")) {
        candidates.push(path.join(legalDir, file));
      }
    }
  }

  return candidates.filter((p) => existsSync(p));
}

describe("Arabic Copy Glossary & Trust Config", () => {
  it("contains zero banned Arabic terms in messages, seeds, legal docs, or demo data", () => {
    const files = collectScannedFiles();
    expect(files.length).toBeGreaterThanOrEqual(6);

    const violations: Array<{ file: string; term: string }> = [];
    for (const filePath of files) {
      const content = readFileSync(filePath, "utf8");
      for (const term of BANNED_AR_TERMS) {
        if (content.includes(term)) {
          violations.push({ file: path.relative(process.cwd(), filePath), term });
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("exposes BRAND_NAME_AR, payment SVG assets, and 6 Kuwait governorate ETAs in STORE_CONFIG", () => {
    expect(BRAND_NAME_AR).toBeTruthy();
    expect(STORE_CONFIG.brandNameAr).toBe(BRAND_NAME_AR);
    expect(STORE_CONFIG.governorateEtas.length).toBe(6);
    expect(existsSync(path.join(process.cwd(), "docs", "AR_GLOSSARY.md"))).toBe(true);
    expect(existsSync(path.join(process.cwd(), "public", "brand", "knet-logo.svg"))).toBe(true);
    expect(existsSync(path.join(process.cwd(), "public", "brand", "apple-pay-logo.svg"))).toBe(true);
  });

  it("gates live payment readiness strictly on configured provider + API key", () => {
    expect(isLivePaymentConfigured()).toBe(false);
  });
});
