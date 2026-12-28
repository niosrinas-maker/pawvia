export type ProductCategory =
  | "clothing"
  | "collars_leashes"
  | "toys"
  | "bowls_feeders"
  | "beds_grooming"
  | "accessories";

export type PetType = "dog" | "cat" | "bird" | "small_pet";

export type ProductSize = "XS" | "S" | "M" | "L" | "XL";

export type ProductSizeMeasurements = {
  neck_cm?: number | null;
  chest_cm?: number | null;
  back_length_cm?: number | null;
};

export type ProductSizeChart = Partial<Record<ProductSize, ProductSizeMeasurements>>;

export type ProductRatingSummary = {
  product_id: string;
  avg_rating: number;
  review_count: number;
};

export type AnimationPreset =
  | "levitation"
  | "turntable"
  | "tilt_parallax"
  | "flip_reveal"
  | "sparkle_aura"
  | "glb_viewer";

export type AnimationSpeed = "slow" | "medium" | "fast";

export type StageTheme = "warm_cream" | "soft_pink" | "minimal_white";

export type ImageCrop = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type ImageEntry =
  | string
  | {
      url: string;
      crop?: ImageCrop;
    };

export type ProductImages = {
  main: ImageEntry;
  front?: ImageEntry;
  side?: ImageEntry;
  back?: ImageEntry;
  lifestyle?: ImageEntry[];
};

export type ProductAnimationConfig = {
  version: 1;
  preset: AnimationPreset;
  speed: AnimationSpeed;
  autoPlay: boolean;
  stage: StageTheme;
  intensity: number;
};

export type ProductRow = {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  description_en: string;
  description_ar: string;
  category: ProductCategory;
  pet_types: PetType[];
  price_kwd: number;
  sale_price_kwd: number | null;
  sku: string;
  photo_prefix?: string | null;
  images: ProductImages;
  model_3d_url: string | null;
  animation_config: ProductAnimationConfig;
  size_chart?: ProductSizeChart | null;
  tags: string[];
  bundle_with: string[];
  bundle_discount_percent: number;
  key_spec_en?: string | null;
  key_spec_ar?: string | null;
  bundle_spotlight?: boolean;
  highlights_en?: string[];
  highlights_ar?: string[];
  materials_en?: string | null;
  materials_ar?: string | null;
  care_en?: string | null;
  care_ar?: string | null;
  reward_points?: number | null;
  express_eligible?: boolean;
  is_subscribable?: boolean;
  subscription_discount_percent?: number | null;
  is_new: boolean;
  is_best_seller: boolean;
  is_featured: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type ProductVariantRow = {
  id: string;
  product_id: string;
  size: string;
  color_name: string;
  color_hex: string;
  stock_qty: number;
  sku: string;
  low_stock_threshold: number;
  dimension_label?: string | null;
  length_cm?: number | null;
  width_cm?: number | null;
  height_cm?: number | null;
  price_kwd?: number | null;
  sale_price_kwd?: number | null;
  image_media_id?: string | null;
  updated_at?: string;
};

export type ImportBatchMode =
  | "create_drafts"
  | "update_prices_stock"
  | "update_drafts_full"
  | "undo";

export type ImportBatchRow = {
  id: string;
  admin_user_id: string | null;
  mode: ImportBatchMode;
  file_name: string | null;
  file_sha256: string | null;
  summary: Record<string, unknown>;
  created_at: string;
};

export type ImportChangeRow = {
  id: string;
  batch_id: string;
  entity: "product" | "variant";
  entity_id: string;
  field: string;
  old_value: unknown;
  new_value: unknown;
  created_at: string;
};

export type ProductWithVariants = ProductRow & {
  product_variants: ProductVariantRow[];
  product_media?: ProductMediaRow[];
  rating_summary?: ProductRatingSummary | null;
};

export type BentoSize = "hero" | "wide" | "tall" | "small";

export type CollectionFilter = {
  pet_type?: PetType;
  category?: ProductCategory;
  tag?: string;
};

export type CollectionRow = {
  id: string;
  slug: string;
  title_en: string;
  title_ar: string;
  hook_en: string;
  hook_ar: string;
  image_url: string | null;
  filter: CollectionFilter;
  href: string | null;
  bento_size: BentoSize;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type PetTipRow = {
  id: string;
  title_en: string;
  title_ar: string;
  body_en: string;
  body_ar: string;
  image_url: string | null;
  cta_label_en: string;
  cta_label_ar: string;
  cta_href: string;
  sort_order: number;
  is_active: boolean;
};

export type DeliverySettings = {
  standard_fee_kwd: number;
  free_threshold_kwd: number;
};

export type ExpressSettings = {
  enabled: boolean;
  fee_kwd: number;
  cutoff_time: string;
  service_hours: string;
  area_slugs: string[];
  promise_minutes: number | null;
};

export type RewardsSettings = {
  enabled: boolean;
  points_per_kwd: number;
  kwd_per_100_points: number;
};

export type SubscriptionSettings = {
  enabled: boolean;
  intervals: Array<2 | 4 | 6>;
  default_discount_percent: number;
};

export type SizingSettings = {
  bed_clearance_cm: number;
};

export type StoreSettingsBundle = {
  delivery: DeliverySettings;
  express: ExpressSettings;
  rewards: RewardsSettings;
  subscription: SubscriptionSettings;
  sizing: SizingSettings;
};

export type StoreSettingRow = {
  key: string;
  value: Record<string, unknown>;
  updated_at: string;
};

export type BreedRow = {
  id: string;
  species: "dog" | "cat";
  slug: string;
  name_en: string;
  name_ar: string;
  size_class: string;
  weight_kg_min: number;
  weight_kg_max: number;
  chest_cm_typical: number;
  back_cm_typical: number;
  neck_cm_typical: number;
  length_cm_typical: number;
  is_verified: boolean;
};

export type RewardPointsLedgerRow = {
  id: string;
  user_id: string;
  order_id: string | null;
  points: number;
  kind: "earn" | "redeem" | "adjust" | "expire";
  note: string;
  created_at: string;
};

export type SubscriptionItemSnapshot = {
  product_id: string;
  variant_id: string | null;
  slug: string;
  name_en: string;
  name_ar: string;
  size: string | null;
  color_name: string | null;
  quantity: number;
  interval_weeks: 2 | 4 | 6;
  unit_price_kwd: number;
};

export type SubscriptionRow = {
  id: string;
  user_id: string;
  source_order_id: string | null;
  items: SubscriptionItemSnapshot[];
  interval_weeks: 2 | 4 | 6;
  next_run_on: string | null;
  status: "active" | "paused" | "cancelled";
  address: Record<string, unknown>;
  created_at: string;
};

export type AdminSubscriptionRow = SubscriptionRow & {
  order_number: string | null;
  customer_name: string;
  phone: string;
};

export type AdminSubscriptionSummary = {
  active_count: number;
  paused_count: number;
  cancelled_count: number;
  upcoming_7_days_count: number;
  subscriptions: AdminSubscriptionRow[];
};

export type ProductMediaKind =
  | "front"
  | "side"
  | "back"
  | "lifestyle"
  | "macro"
  | "detail"
  | "spin_frame";

export type ProductMediaRow = {
  id: string;
  product_id: string;
  kind: ProductMediaKind;
  url: string;
  alt_en: string;
  alt_ar: string;
  color_hex: string | null;
  variant_id: string | null;
  sort_order: number;
  created_at: string;
};

export type PaymentMethod = "knet" | "apple_pay" | "card" | "cod" | "whatsapp";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";
export type OrderStatus =
  | "awaiting_payment"
  | "pending"
  | "packed"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

export type OrderLineSnapshot = {
  product_id: string;
  variant_id: string | null;
  slug: string;
  name_en: string;
  name_ar: string;
  size: string | null;
  color_name: string | null;
  unit_price_kwd: number;
  quantity: number;
  line_total_kwd: number;
  image_url: string;
  purchase_type?: "one_time" | "subscription";
  interval_weeks?: number | null;
};

export type OrderRow = {
  id: string;
  order_number: string;
  user_id: string | null;
  customer_name: string;
  phone: string;
  email: string | null;
  governorate: string;
  area: string;
  block: string;
  street: string;
  avenue: string | null;
  house_building: string;
  floor_flat: string | null;
  paci_number: string | null;
  map_lat: number | null;
  map_lng: number | null;
  delivery_type: string;
  delivery_slot: string | null;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  status: OrderStatus;
  items: OrderLineSnapshot[];
  subtotal_kwd: number;
  discount_kwd: number;
  delivery_fee_kwd: number;
  credit_used_kwd: number;
  total_kwd: number;
  coupon_code: string | null;
  notes: string | null;
  gateway_ref: string | null;
  public_token?: string;
  expires_at?: string | null;
  reward_points_earned?: number;
  express_requested?: boolean;
  created_at: string;
};

export type PaymentEventRow = {
  id: string;
  provider: string;
  event_type: string;
  order_number: string | null;
  gateway_ref: string | null;
  status: "accepted" | "rejected" | "duplicate" | "error";
  reason: string | null;
  amount_kwd: number | null;
  currency: string | null;
  raw_payload: Record<string, unknown>;
  created_at: string;
};

export type PetProfileRow = {
  id: string;
  user_id: string;
  name: string;
  species: PetType;
  breed: string | null;
  birthday: string | null;
  weight_kg: number | null;
  chest_cm: number | null;
  back_length_cm: number | null;
  neck_cm: number | null;
  recommended_size: ProductSize | null;
  photo_url: string | null;
  created_at: string;
};

export type CouponRow = {
  id: string;
  code: string;
  type: "percent" | "fixed";
  value: number;
  min_order_kwd: number;
  max_uses: number | null;
  uses_count: number;
  per_customer_limit: number | null;
  starts_at: string | null;
  expires_at: string | null;
  is_active: boolean;
  stackable?: boolean;
  max_discount_kwd?: number | null;
};

export type ReviewStatus = "pending" | "approved" | "rejected";

export type ReviewRow = {
  id: string;
  product_id: string;
  user_id: string;
  author_name: string;
  rating: number;
  title: string;
  body: string;
  pet_name: string | null;
  pet_photo_urls: string[];
  is_verified_purchase: boolean;
  status: ReviewStatus;
  created_at: string;
};

export type BannerPlacement = "announcement" | "hero_strip" | "campaign";

export type BannerRow = {
  id: string;
  title_en: string;
  title_ar: string;
  subtitle_en: string;
  subtitle_ar: string;
  image_url: string | null;
  cta_href: string;
  placement: BannerPlacement;
  starts_at: string | null;
  ends_at: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type AdminLowStockRow = {
  variant_id: string;
  product_id: string;
  product_slug: string;
  product_name_en: string;
  product_sku: string;
  variant_sku: string;
  size: ProductSize;
  color_name: string;
  color_hex: string;
  stock_qty: number;
  low_stock_threshold: number;
};

export type AdminCustomerPetSummary = {
  id: string;
  name: string;
  species: PetType;
  recommended_size: ProductSize | null;
};

export type AdminCustomerSummaryRow = {
  customer_key: string;
  user_id: string | null;
  customer_name: string;
  phone: string;
  email: string | null;
  order_count: number;
  total_spent_kwd: number;
  last_order_at: string;
  pets: AdminCustomerPetSummary[];
};

export type StoreCreditLedgerRow = {
  id: string;
  user_id: string;
  amount_kwd: number;
  reason: string;
  reference_id: string | null;
  created_at: string;
};

export type ReferralRow = {
  id: string;
  referrer_user_id: string;
  referred_user_id: string | null;
  referral_code: string;
  status: "code_owner" | "pending" | "rewarded";
  reward_kwd: number;
  created_at: string;
  rewarded_at: string | null;
};

export type CareArticleRow = {
  id: string;
  slug: string;
  title_en: string;
  title_ar: string;
  excerpt_en: string;
  excerpt_ar: string;
  body_en: string;
  body_ar: string;
  cover_url: string | null;
  tags: string[];
  published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      products: {
        Row: ProductRow;
        Insert: Omit<ProductRow, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<ProductRow, "id">>;
        Relationships: [];
      };
      product_variants: {
        Row: ProductVariantRow;
        Insert: Omit<ProductVariantRow, "id"> & { id?: string };
        Update: Partial<Omit<ProductVariantRow, "id">>;
        Relationships: [];
      };
      orders: {
        Row: OrderRow;
        Insert: Omit<OrderRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<OrderRow, "id">>;
        Relationships: [];
      };
      pet_profiles: {
        Row: PetProfileRow;
        Insert: Omit<PetProfileRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<PetProfileRow, "id">>;
        Relationships: [];
      };
      coupons: {
        Row: CouponRow;
        Insert: Omit<CouponRow, "id" | "uses_count"> & {
          id?: string;
          uses_count?: number;
        };
        Update: Partial<Omit<CouponRow, "id">>;
        Relationships: [];
      };
      reviews: {
        Row: ReviewRow;
        Insert: Omit<ReviewRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<ReviewRow, "id">>;
        Relationships: [];
      };
      banners: {
        Row: BannerRow;
        Insert: Omit<BannerRow, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<BannerRow, "id">>;
        Relationships: [];
      };
      store_credit_ledger: {
        Row: StoreCreditLedgerRow;
        Insert: Omit<StoreCreditLedgerRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<StoreCreditLedgerRow, "id">>;
        Relationships: [];
      };
      referrals: {
        Row: ReferralRow;
        Insert: Omit<ReferralRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<ReferralRow, "id">>;
        Relationships: [];
      };
      care_articles: {
        Row: CareArticleRow;
        Insert: Omit<CareArticleRow, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<CareArticleRow, "id">>;
        Relationships: [];
      };
      payment_events: {
        Row: PaymentEventRow;
        Insert: Omit<PaymentEventRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<PaymentEventRow, "id">>;
        Relationships: [];
      };
      collections: {
        Row: CollectionRow;
        Insert: Omit<CollectionRow, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Omit<CollectionRow, "id">>;
        Relationships: [];
      };
      pet_tips: {
        Row: PetTipRow;
        Insert: Omit<PetTipRow, "id"> & { id?: string };
        Update: Partial<Omit<PetTipRow, "id">>;
        Relationships: [];
      };
      product_media: {
        Row: ProductMediaRow;
        Insert: Omit<ProductMediaRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<ProductMediaRow, "id">>;
        Relationships: [];
      };
      store_settings: {
        Row: StoreSettingRow;
        Insert: Omit<StoreSettingRow, "updated_at"> & { updated_at?: string };
        Update: Partial<StoreSettingRow>;
        Relationships: [];
      };
      breeds: {
        Row: BreedRow;
        Insert: Omit<BreedRow, "id"> & { id?: string };
        Update: Partial<Omit<BreedRow, "id">>;
        Relationships: [];
      };
      reward_points_ledger: {
        Row: RewardPointsLedgerRow;
        Insert: Omit<RewardPointsLedgerRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<RewardPointsLedgerRow, "id">>;
        Relationships: [];
      };
      subscriptions: {
        Row: SubscriptionRow;
        Insert: Omit<SubscriptionRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<SubscriptionRow, "id">>;
        Relationships: [];
      };
      import_batches: {
        Row: ImportBatchRow;
        Insert: Omit<ImportBatchRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<ImportBatchRow, "id">>;
        Relationships: [];
      };
      import_changes: {
        Row: ImportChangeRow;
        Insert: Omit<ImportChangeRow, "id" | "created_at"> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Omit<ImportChangeRow, "id">>;
        Relationships: [];
      };
    };
    Views: {
      product_rating_summary: {
        Row: ProductRatingSummary;
        Relationships: [];
      };
      my_reward_balance: {
        Row: { user_id: string; balance_points: number };
        Relationships: [];
      };
    };
    Functions: {
      admin_low_stock: {
        Args: Record<string, never>;
        Returns: AdminLowStockRow[];
      };
      collection_counts: {
        Args: Record<string, never>;
        Returns: Array<{ slug: string; product_count: number }>;
      };
      admin_customer_summary: {
        Args: Record<string, never>;
        Returns: AdminCustomerSummaryRow[];
      };
      admin_generate_birthday_coupons: {
        Args: Record<string, never>;
        Returns: { count: number; codes: string[] };
      };
      validate_coupon: {
        Args: {
          p_code: string;
          p_subtotal: number;
          p_phone?: string | null;
          p_has_bundle?: boolean;
          p_bundle_discount?: number;
          p_client_ip?: string | null;
        };
        Returns: Record<string, unknown>;
      };
      create_order: {
        Args: { payload: Record<string, unknown> };
        Returns: Record<string, unknown>;
      };
      my_orders: {
        Args: Record<string, never>;
        Returns: OrderRow[];
      };
      get_order_public: {
        Args: {
          p_order_number: string;
          p_token?: string | null;
          p_client_ip?: string | null;
        };
        Returns: OrderRow | null;
      };
      is_first_time_cod: {
        Args: { p_phone: string };
        Returns: boolean;
      };
      release_expired_holds: {
        Args: Record<string, never>;
        Returns: { released_count: number; order_numbers: string[] };
      };
      get_effective_variant_stock: {
        Args: { p_variant_ids?: string[] | null };
        Returns: Array<{ variant_id: string; available_qty: number }>;
      };
      release_expired_order_holds: {
        Args: Record<string, never>;
        Returns: { released_count: number; order_numbers: string[] };
      };
      admin_release_expired_order_holds: {
        Args: Record<string, never>;
        Returns: { released_count: number; order_numbers: string[] };
      };
      submit_review: {
        Args: { payload: Record<string, unknown> };
        Returns: Record<string, unknown>;
      };
      get_or_create_referral_code: {
        Args: Record<string, never>;
        Returns: string;
      };
      claim_referral_code: {
        Args: { p_code: string };
        Returns: boolean;
      };
      redeem_points: {
        Args: { p_points: number };
        Returns: {
          redeemed_points: number;
          credit_added_kwd: number;
          remaining_points: number;
        };
      };
      pause_subscription: {
        Args: { p_id: string };
        Returns: boolean;
      };
      resume_subscription: {
        Args: { p_id: string };
        Returns: boolean;
      };
      skip_next_delivery: {
        Args: { p_id: string };
        Returns: string;
      };
      cancel_subscription: {
        Args: { p_id: string };
        Returns: boolean;
      };
      admin_subscription_summary: {
        Args: Record<string, never>;
        Returns: AdminSubscriptionSummary;
      };
      admin_bulk_import_products: {
        Args: { payload: Record<string, unknown> };
        Returns: {
          batch_id?: string;
          created_products: number;
          updated_products: number;
          created_variants: number;
          updated_variants?: number;
          skipped_slugs: Array<{ slug: string; reason: string }>;
          conflicts?: Array<{
            slug: string;
            sku: string | null;
            csv_updated_at: string;
            db_updated_at: string;
          }>;
          results: Array<{
            slug: string;
            status: "created" | "updated" | "skipped" | "conflict";
            variant_count: number;
            reason: string | null;
          }>;
        };
      };
      admin_undo_import_batch: {
        Args: { p_batch_id: string };
        Returns: {
          ok: boolean;
          undo_batch_id: string;
          restored_count: number;
          deleted_drafts_count: number;
          skipped_count: number;
          skipped_details: Array<{
            entity: "product" | "variant";
            entity_id: string;
            field: string;
            reason: string;
          }>;
        };
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
