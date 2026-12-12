# Pawvia Arabic Terminology & Style Glossary (`docs/AR_GLOSSARY.md`)

This glossary defines the approved Arabic shopping terminology for **Pawvia** in Kuwait so storefront copy, database seeds, and future catalog additions remain natural, accurate, and culturally appropriate.

> **Native Review Note:** All terms below—including the brand transliteration choice—must be reviewed and confirmed by a native Kuwaiti Arabic speaker prior to full commercial launch.

---

## 1. Brand Transliteration (`BRAND_NAME_AR`)

- **Config Location:** `BRAND_NAME_AR` in [`src/lib/config.ts`](../src/lib/config.ts)
- **Current Default:** `"بافيا"`
- **Alternative for Owner Confirmation:** `"باوفيا"`
- Updating `BRAND_NAME_AR` in `src/lib/config.ts` updates page `<title>`, metadata, Header/Footer, `next-intl` Arabic bundle interpolation (`src/i18n/request.ts`), WhatsApp templates, and legal markdown pages automatically.

---

## 2. Approved vs. Banned Terms

| English Term | Approved Arabic Term | Banned / Avoided Term(s) | Reason |
| :--- | :--- | :--- | :--- |
| Hooded harness coat | معطف قطيفة بقبعة مع هارنس (حزام صدري) | معطف قطيفة بقلنسوة مع حمّالة صدر | `حمّالة صدر` translates to a woman's bra; `قلنسوة` is archaic/literary compared to `قبعة`. |
| Harness | هارنس (حزام صدري) | حمّالة صدر / أطقم الحمّالات | Standard pet-retail term understood in Kuwait. |
| Hood / Hooded | قبعة / بقبعة | قلنسوة / بقلنسوة | Natural modern Arabic. |
| Pet owners / Pet parents | أصحاب الحيوانات الأليفة | مربي الحيوانات الأليفة | Customer-friendly boutique tone (`owners`) rather than commercial breeders (`مربي`). |
| Paw charm / Paw-tag collar | ميدالية بصمة الكف / طوق ناعم بميدالية بصمة الكف | تعليقة بصمة / طوق ناعم بتعليقة بصمة | Clear hardware accessory terminology (`ميدالية بصمة الكف`). |
| Bird perches | أعواد الجثوم | أعشاش | Accurate translation of `perches` (nests = `أعشاش`). |

---

## 3. Currency & Numbers in RTL

- Kuwaiti Dinar always uses **3 decimal places** with **Latin digits** (`Intl.NumberFormat("ar-KW-u-nu-latn")`), e.g. `3.900 د.ك`.
- Prices (`<Price />`, cart totals) and Kuwait phone fields (`+965 55123456`) render with `dir="ltr"` inside RTL layouts to prevent bidirectional digit reordering.
