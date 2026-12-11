import type { ProductCategory } from "@/types/db";

export interface CategoryVariantSchema {
  optionLabelEn: string;
  optionLabelAr: string;
  defaultOption: string;
  presetOptions: string[];
  allowCustomOption: boolean;
  requiresExplicitSelection: boolean;
}

export const CATEGORY_VARIANT_SCHEMAS: Record<ProductCategory, CategoryVariantSchema> = {
  clothing: {
    optionLabelEn: "Size",
    optionLabelAr: "المقاس",
    defaultOption: "S",
    presetOptions: ["XS", "S", "M", "L", "XL"],
    allowCustomOption: false,
    requiresExplicitSelection: true,
  },
  bowls_feeders: {
    optionLabelEn: "Capacity",
    optionLabelAr: "السعة",
    defaultOption: "500ml",
    presetOptions: ["250ml", "350ml", "500ml", "650ml", "750ml", "1L", "One Size"],
    allowCustomOption: true,
    requiresExplicitSelection: false,
  },
  collars_leashes: {
    optionLabelEn: "Fit / Length",
    optionLabelAr: "المقاس / الطول",
    defaultOption: "Adjustable (One Size)",
    presetOptions: [
      "Adjustable (One Size)",
      "S (25–35 cm)",
      "M (35–45 cm)",
      "L (45–55 cm)",
      "1.5m Leash",
    ],
    allowCustomOption: true,
    requiresExplicitSelection: false,
  },
  toys: {
    optionLabelEn: "Option",
    optionLabelAr: "الخيار",
    defaultOption: "One Size",
    presetOptions: ["One Size", "Small", "Standard", "Large"],
    allowCustomOption: true,
    requiresExplicitSelection: false,
  },
  beds_grooming: {
    optionLabelEn: "Option / Size",
    optionLabelAr: "المقاس / القطر",
    defaultOption: "One Size",
    presetOptions: ["One Size", "50 cm", "55 cm", "70 cm", "75 cm", "90 cm"],
    allowCustomOption: true,
    requiresExplicitSelection: false,
  },
  accessories: {
    optionLabelEn: "Option",
    optionLabelAr: "الخيار",
    defaultOption: "One Size",
    presetOptions: ["One Size", "Small", "Standard", "Large"],
    allowCustomOption: true,
    requiresExplicitSelection: false,
  },
};

export function getCategoryVariantSchema(category: ProductCategory): CategoryVariantSchema {
  return CATEGORY_VARIANT_SCHEMAS[category] ?? CATEGORY_VARIANT_SCHEMAS.accessories;
}
