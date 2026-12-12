import { createPublicServerClient } from "@/lib/supabase/server";
import type { CareArticleRow } from "@/types/db";

export const FALLBACK_CARE_ARTICLES: CareArticleRow[] = [
  {
    id: "31111111-1111-4111-8111-111111111101",
    slug: "kuwait-winter-knitwear-guide",
    title_en: "Kuwait Winter Knitwear Guide",
    title_ar: "دليل الملابس الشتوية المحبوكة في الكويت",
    excerpt_en:
      "Keep dogs and cats comfortable through crisp Kuwait desert evenings and indoor air conditioning with breathable knit layers.",
    excerpt_ar:
      "حافظ على راحة الكلاب والقطط خلال ليالي الشتاء الباردة وأجواء التكييف المنزلي بطبقات محبوكة تسمح بالتهوية.",
    body_en:
      "## Why Pets Need Light Layers in Kuwait\n\nEven though Kuwait winters are mild by day, evening desert breezes and chilled indoor AC can leave short-haired dogs and indoor cats shivering.\n\n- **Choose breathable yarns:** Soft acrylic-cotton knits keep warmth in without trapping excess moisture.\n- **Check underarm mobility:** Look for ribbed cuffs that stretch gently around the chest and shoulders.\n- **Plush coats for late walks:** Switch to a fleece-lined harness coat for breezy Corniche strolls.\n\n[Browse Winter Clothing](/en/shop/clothing)",
    body_ar:
      "## لماذا تحتاج الحيوانات الأليفة لطبقات دافئة في شتاء الكويت\n\nرغم اعتدال نهار الشتاء في الكويت، إلا أن نسيم المساء البارد وهواء المكيفات قد يسبب البرودة للكلاب قصيرة الشعر والقطط المنزلية.\n\n- **اختر خيوطاً تسمح بالتهوية:** الكنزات المحبوكة الناعمة تحفظ الدفء دون حبس الرطوبة.\n- **تأكد من حرية الحركة:** الأساور المضلعة تمنح راحة مثالية حول الصدر والأكتاف.\n- **معاطف القطيفة للمشي المسائي:** مثالية للنزهات المسائية على الواجهة البحرية.\n\n[تصفح الملابس الشتوية](/ar/shop/clothing)",
    cover_url: "/demo/crops/hero-cat.webp",
    tags: ["winter", "knitwear", "kuwait"],
    published: true,
    published_at: "2026-12-01T10:00:00Z",
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
  },
  {
    id: "31111111-1111-4111-8111-111111111102",
    slug: "protecting-paws-kuwait-summer",
    title_en: "Protecting Paws in the Kuwait Summer",
    title_ar: "حماية كفوف أليفك في صيف الكويت",
    excerpt_en:
      "Practical daily tips for timing walks, checking pavement heat, and keeping paws moisturized during hot months.",
    excerpt_ar:
      "نصائح يومية عملية لاختيار أوقات المشي وفحص حرارة الأرصفة وترطيب الكفوف خلال أشهر الصيف الحارة.",
    body_en:
      "## The 5-Second Pavement Test\n\nBefore stepping out in Kuwait summer heat, place the back of your hand on the asphalt for five seconds. If it feels too hot for your hand, it is too hot for paws.\n\n- **Walk at dawn or after sunset:** Early morning and late evening walks keep your pet safe and cool.\n- **Hydration & quick rinses:** Keep fresh water handy and wipe paws after sandy walks.\n- **Indoor enrichment:** Rotate squeaky toys and rope chews indoors when midday heat peaks.\n\n[Explore Toys & Walk Gear](/en/shop/toys)",
    body_ar:
      "## اختبار الخمس ثوانٍ للأرصفة\n\nقبل الخروج في حرارة صيف الكويت، ضع ظهر يدك على الرصيف لمدة خمس ثوانٍ؛ إذا كان ساخناً على يدك فهو مؤذٍ لكفوف أليفك.\n\n- **المشي فجراً أو بعد الغروب:** الأوقات الباردة تحمي أليفك من الإجهاد الحراري.\n- **الترطيب المستمر:** احمل معك ماءً عذباً وامسح الكفوف بعد المشي على الرمل.\n- **ألعاب منزلية ممتعة:** استبدل جولات الظهيرة بألعاب المضغ والتسلية داخل المنزل.\n\n[اكتشف الألعاب ومستلزمات المشي](/ar/shop/toys)",
    cover_url: "/demo/crops/pink-bow-main.webp",
    tags: ["summer", "paw-care", "kuwait"],
    published: true,
    published_at: "2026-12-02T10:00:00Z",
    created_at: "2026-12-02T10:00:00Z",
    updated_at: "2026-12-02T10:00:00Z",
  },
  {
    id: "31111111-1111-4111-8111-111111111103",
    slug: "how-to-measure-your-pet",
    title_en: "How to Measure Your Pet for the Perfect Fit",
    title_ar: "كيف تقيس حيوانك الأليف لاختيار المقاس المثالي",
    excerpt_en:
      "Measure neck girth, chest circumference, and back length in 60 seconds, then calculate your exact Pawvia size.",
    excerpt_ar:
      "قِس محيط الرقبة ومحيط الصدر وطول الظهر في 60 ثانية واحسب مقاس بافيا المناسب فوراً.",
    body_en:
      "## Three Quick Measurements\n\nGrab a soft fabric tape measure while your dog or cat is standing calmly:\n\n1. **Neck Girth:** Measure loosely around the collar line.\n2. **Chest Girth:** Measure the widest part of the ribcage behind the front legs.\n3. **Back Length:** Measure from the base of the neck to the base of the tail.\n\nReady to find your match? [Open the Smart Size Calculator](/en/size-guide)",
    body_ar:
      "## ثلاثة قياسات سريعة\n\nاستخدم شريط قياس قماشي مرن أثناء وقوف أليفك بهدوء:\n\n1. **محيط الرقبة:** قِس برفق حول موضع الطوق.\n2. **محيط الصدر:** قِس أوسع جزء من القفص الصدري خلف الأرجل الأمامية.\n3. **طول الظهر:** قِس من قاعدة الرقبة حتى بداية الذيل.\n\nجاهز لمعرفة المقاس؟ [افتح حاسبة المقاسات الذكية](/ar/size-guide)",
    cover_url: "/demo/crops/plush-hood-main.webp",
    tags: ["sizing", "fit-guide", "clothing"],
    published: true,
    published_at: "2026-12-03T10:00:00Z",
    created_at: "2026-12-03T10:00:00Z",
    updated_at: "2026-12-03T10:00:00Z",
  },
];

export async function getPublishedCareArticles(): Promise<CareArticleRow[]> {
  const supabase = createPublicServerClient();
  if (!supabase) return FALLBACK_CARE_ARTICLES;

  try {
    const { data, error } = await supabase
      .from("care_articles")
      .select("*")
      .eq("published", true)
      .order("published_at", { ascending: false });

    if (error || !data || data.length === 0) {
      return FALLBACK_CARE_ARTICLES;
    }
    return data as unknown as CareArticleRow[];
  } catch {
    return FALLBACK_CARE_ARTICLES;
  }
}

export async function getCareArticleBySlug(slug: string): Promise<CareArticleRow | null> {
  const supabase = createPublicServerClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("care_articles")
        .select("*")
        .eq("slug", slug)
        .eq("published", true)
        .maybeSingle();
      if (!error && data) {
        return data as unknown as CareArticleRow;
      }
    } catch {
      // Fallback below
    }
  }
  return FALLBACK_CARE_ARTICLES.find((a) => a.slug === slug) ?? null;
}
