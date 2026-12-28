-- P1 — Index foreign keys used by B2B delivery/payment lookups.
-- Safe additive migration: no rows are changed and existing indexes are preserved.
-- These two missing FK indexes were identified by Supabase Performance Advisors.

CREATE INDEX IF NOT EXISTS b2b_forecast_deliveries_prospect_id_idx
  ON public.b2b_forecast_deliveries (prospect_id);

CREATE INDEX IF NOT EXISTS b2b_payments_concierge_id_idx
  ON public.b2b_payments (concierge_id);
