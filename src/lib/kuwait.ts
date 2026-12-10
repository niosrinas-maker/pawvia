export interface KuwaitArea {
  id: string;
  name_en: string;
  name_ar: string;
}

export interface KuwaitGovernorate {
  id: string;
  name_en: string;
  name_ar: string;
  areas: KuwaitArea[];
}

/**
 * Editable Kuwait Governorates & Areas reference data.
 * Owner should review area coverage and delivery restrictions before launch.
 */
export const KUWAIT_GOVERNORATES: KuwaitGovernorate[] = [
  {
    id: "asimah",
    name_en: "Al Asimah (Capital)",
    name_ar: "العاصمة",
    areas: [
      { id: "kuwait-city", name_en: "Kuwait City", name_ar: "مدينة الكويت" },
      { id: "sharq", name_en: "Sharq", name_ar: "شرق" },
      { id: "salhiya", name_en: "Salhiya", name_ar: "الصالحية" },
      { id: "dasman", name_en: "Dasman", name_ar: "دسمان" },
      { id: "mirqab", name_en: "Mirqab", name_ar: "المرقاب" },
      { id: "qibla", name_en: "Qibla", name_ar: "القبلة" },
      { id: "bneid-al-gar", name_en: "Bneid Al-Gar", name_ar: "بنيد القار" },
      { id: "kaifan", name_en: "Kaifan", name_ar: "كيفان" },
      { id: "shamiya", name_en: "Shamiya", name_ar: "الشامية" },
      { id: "rawda", name_en: "Rawda", name_ar: "الروضة" },
      { id: "adailiya", name_en: "Adailiya", name_ar: "العديلية" },
      { id: "khaldiya", name_en: "Khaldiya", name_ar: "الخالدية" },
      { id: "faiha", name_en: "Faiha", name_ar: "الفيحاء" },
      { id: "qadsiya", name_en: "Qadsiya", name_ar: "القادسية" },
      { id: "nuzha", name_en: "Nuzha", name_ar: "النزهة" },
      { id: "yarmouk", name_en: "Yarmouk", name_ar: "اليرموك" },
      { id: "shuwaikh", name_en: "Shuwaikh", name_ar: "الشويخ" },
      { id: "sulaibikhat", name_en: "Sulaibikhat", name_ar: "الصليبيخات" },
      { id: "doha", name_en: "Doha", name_ar: "الدوحة" },
      { id: "qortuba", name_en: "Qortuba", name_ar: "قرطبة" },
      { id: "surra", name_en: "Surra", name_ar: "السرة" },
      { id: "jaber-al-ahmad", name_en: "Jaber Al-Ahmad City", name_ar: "مدينة جابر الأحمد" },
    ],
  },
  {
    id: "hawalli",
    name_en: "Hawalli",
    name_ar: "حولي",
    areas: [
      { id: "hawalli", name_en: "Hawalli", name_ar: "حولي" },
      { id: "salmiya", name_en: "Salmiya", name_ar: "السالمية" },
      { id: "jabriya", name_en: "Jabriya", name_ar: "الجابرية" },
      { id: "rumaithiya", name_en: "Rumaithiya", name_ar: "الرميثية" },
      { id: "salwa", name_en: "Salwa", name_ar: "سلوى" },
      { id: "mishref", name_en: "Mishref", name_ar: "مشرف" },
      { id: "bayan", name_en: "Bayan", name_ar: "بيان" },
      { id: "shuhada", name_en: "Shuhada", name_ar: "الشهداء" },
      { id: "siddiq", name_en: "Siddiq", name_ar: "الصديق" },
      { id: "hitteen", name_en: "Hitteen", name_ar: "حطين" },
      { id: "zahra", name_en: "Zahra", name_ar: "الزهراء" },
      { id: "salam", name_en: "Salam", name_ar: "السلام" },
    ],
  },
  {
    id: "farwaniya",
    name_en: "Farwaniya",
    name_ar: "الفروانية",
    areas: [
      { id: "farwaniya", name_en: "Farwaniya", name_ar: "الفروانية" },
      { id: "khaitan", name_en: "Khaitan", name_ar: "خيطان" },
      { id: "jleeb", name_en: "Jleeb Al-Shuyoukh", name_ar: "جليب الشيوخ" },
      { id: "ardiya", name_en: "Ardiya", name_ar: "العارضية" },
      { id: "omariya", name_en: "Omariya", name_ar: "العمرية" },
      { id: "rai", name_en: "Rai", name_ar: "الري" },
      { id: "andalus", name_en: "Andalus", name_ar: "الأندلس" },
      { id: "rigga", name_en: "Rigga", name_ar: "الرقعي" },
      { id: "sabah-al-nasser", name_en: "Sabah Al-Nasser", name_ar: "صباح الناصر" },
      { id: "ishbiliya", name_en: "Ishbiliya", name_ar: "إشبيلية" },
      { id: "firdous", name_en: "Firdous", name_ar: "الفردوس" },
      { id: "abdullah-al-mubarak", name_en: "Abdullah Al-Mubarak", name_ar: "عبدالله المبارك" },
    ],
  },
  {
    id: "ahmadi",
    name_en: "Ahmadi",
    name_ar: "الأحمدي",
    areas: [
      { id: "ahmadi", name_en: "Ahmadi", name_ar: "الأحمدي" },
      { id: "mangaf", name_en: "Mangaf", name_ar: "المنقف" },
      { id: "fahaheel", name_en: "Fahaheel", name_ar: "الفحيحيل" },
      { id: "mahboula", name_en: "Mahboula", name_ar: "المهبولة" },
      { id: "fintas", name_en: "Fintas", name_ar: "الفنطاس" },
      { id: "abu-halifa", name_en: "Abu Halifa", name_ar: "أبو حليفة" },
      { id: "riqqa", name_en: "Riqqa", name_ar: "الرقة" },
      { id: "sabahiya", name_en: "Sabahiya", name_ar: "الصباحية" },
      { id: "egaila", name_en: "Egaila", name_ar: "العقيلة" },
      { id: "hadiya", name_en: "Hadiya", name_ar: "هدية" },
      { id: "wafra", name_en: "Wafra", name_ar: "الوفرة" },
      { id: "sabah-al-ahmad", name_en: "Sabah Al-Ahmad", name_ar: "صباح الأحمد" },
    ],
  },
  {
    id: "mubarak",
    name_en: "Mubarak Al-Kabeer",
    name_ar: "مبارك الكبير",
    areas: [
      { id: "mubarak-al-kabeer", name_en: "Mubarak Al-Kabeer", name_ar: "مبارك الكبير" },
      { id: "sabah-al-salem", name_en: "Sabah Al-Salem", name_ar: "صباح السالم" },
      { id: "adan", name_en: "Adan", name_ar: "العدان" },
      { id: "qusour", name_en: "Qusour", name_ar: "القصور" },
      { id: "qurain", name_en: "Qurain", name_ar: "القرين" },
      { id: "abu-fatira", name_en: "Abu Fatira", name_ar: "أبو فطيرة" },
      { id: "messila", name_en: "Messila", name_ar: "المسيلة" },
      { id: "funaitees", name_en: "Funaitees", name_ar: "الفنيطيس" },
      { id: "abu-al-hasaniya", name_en: "Abu Al-Hasaniya", name_ar: "أبو الحصانية" },
    ],
  },
  {
    id: "jahra",
    name_en: "Jahra",
    name_ar: "الجهراء",
    areas: [
      { id: "jahra", name_en: "Jahra", name_ar: "الجهراء" },
      { id: "qasr", name_en: "Qasr", name_ar: "القصر" },
      { id: "naeem", name_en: "Naeem", name_ar: "النعيم" },
      { id: "oyoun", name_en: "Oyoun", name_ar: "العيون" },
      { id: "waha", name_en: "Waha", name_ar: "الواحة" },
      { id: "taima", name_en: "Taima", name_ar: "تيماء" },
      { id: "saad-al-abdullah", name_en: "Saad Al-Abdullah", name_ar: "سعد العبدالله" },
      { id: "sulaibiya", name_en: "Sulaibiya", name_ar: "الصليبية" },
      { id: "naseem", name_en: "Naseem", name_ar: "النسيم" },
      { id: "amghara", name_en: "Amghara", name_ar: "أمغرة" },
      { id: "abdali", name_en: "Abdali", name_ar: "العبدلي" },
      { id: "kabd", name_en: "Kabd", name_ar: "كبد" },
    ],
  },
];

export function isValidKuwaitPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return /^\d{8}$/.test(digits);
}

export function isValidPaciNumber(paci: string): boolean {
  if (!paci.trim()) return true;
  return /^\d{8}$/.test(paci.trim());
}
