import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { INTRO_GATE_SCRIPT, buildIntroGateScript } from "@/components/layout/IntroCurtain";
import { INTRO_TOTAL_MS, STORE_CONFIG } from "@/lib/config";

describe("Pawvia V2 Prompt A configuration & design tokens", () => {
  it("keeps synchronous head intro gate script strictly under 600 bytes", () => {
    const enabledBytes = Buffer.byteLength(INTRO_GATE_SCRIPT, "utf8");
    const disabledBytes = Buffer.byteLength(buildIntroGateScript(false), "utf8");

    expect(enabledBytes).toBeLessThan(600);
    expect(disabledBytes).toBeLessThan(100);
    expect(INTRO_GATE_SCRIPT).toContain("pawvia:intro");
    expect(INTRO_GATE_SCRIPT).toContain("prefers-reduced-motion");
    expect(INTRO_GATE_SCRIPT).toContain("saveData");
    expect(INTRO_GATE_SCRIPT).toContain("try{");
  });

  it("exposes INTRO_TOTAL_MS and defaults rewardsEnabled to false", () => {
    expect(INTRO_TOTAL_MS).toBe(1400);
    expect(STORE_CONFIG.introTotalMs).toBe(1400);
    expect(STORE_CONFIG.rewardsEnabled).toBe(false);
  });

  it("defines single-source V2 palette CSS variables in globals.css matching MASTER_SPEC", () => {
    const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toContain("--cream: #faf6f0");
    expect(css).toContain("--espresso: #3b2318");
    expect(css).toContain("--rose: #d89aa5");
    expect(css).toContain("--gold: #c9a24b");
    expect(css).toContain("--intro-total-ms: 1400ms");

    const spec = fs.readFileSync(
      path.join(process.cwd(), "docs/PAWVIA_MASTER_SPEC.md"),
      "utf8",
    );
    expect(spec).toContain("--cream #FAF6F0");
    expect(spec).toContain("--espresso #3B2318");
    expect(spec).toContain("--rose #D89AA5");
    expect(spec).toContain("--gold #C9A24B");
  });
});
