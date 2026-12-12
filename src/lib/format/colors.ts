const COLOR_MAP_AR: Record<string, string> = {
  black: "أسود",
  white: "أبيض",
  pink: "وردي",
  blush: "وردي ناعم",
  caramel: "كراميل",
  brown: "بني",
  chocolate: "بني شوكولاتة",
  cream: "كريمي",
  beige: "بيج",
  red: "أحمر",
  blue: "أزرق",
  navy: "كحلي",
  green: "أخضر",
  grey: "رمادي",
  gray: "رمادي",
  gold: "ذهبي",
};

export function localizeColorName(colorName: string, locale: string): string {
  const trimmed = colorName.trim();
  if (!trimmed) return "";
  if (locale !== "ar") return trimmed;
  return COLOR_MAP_AR[trimmed.toLowerCase()] ?? trimmed;
}
