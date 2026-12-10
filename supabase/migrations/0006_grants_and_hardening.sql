-- ============================================================================
-- 0006_grants_and_hardening.sql
-- Ensures baseline PostgreSQL schema, table, and sequence grants exist on
-- fresh Supabase projects. Strict row-level access remains enforced by RLS.
-- Safe to run repeatedly (idempotent).
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT ON TABLE
  public.products,
  public.product_variants,
  public.banners,
  public.reviews,
  public.care_articles
TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
