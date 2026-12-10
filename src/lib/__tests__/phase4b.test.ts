import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { renderSafeMarkdown } from "@/lib/markdown";
import { FALLBACK_CARE_ARTICLES } from "@/lib/supabase/care";

describe("Care Corner safe markdown & seeded guides", () => {
  it("renders headings, lists, and links safely without raw HTML injection", () => {
    const html = renderToStaticMarkup(
      renderSafeMarkdown(
        '## Winter Tips\n\n<script>alert("xss")</script>\n\n- **Soft knit:** warm\n- [Size Guide](/en/size-guide)',
      ),
    );
    expect(html).toContain("<h2");
    expect(html).toContain("Winter Tips");
    expect(html).toContain("Soft knit:</strong>");
    expect(html).toContain('href="/en/size-guide"');
    expect(html).not.toContain("<script>");
  });

  it("includes all three seeded bilingual care articles", () => {
    expect(FALLBACK_CARE_ARTICLES).toHaveLength(3);
    expect(FALLBACK_CARE_ARTICLES.map((a) => a.slug)).toEqual([
      "kuwait-winter-knitwear-guide",
      "protecting-paws-kuwait-summer",
      "how-to-measure-your-pet",
    ]);
  });
});
