-- ============================================================================
-- Edit profile (Instagram-style settings page) — additional profile columns
-- ============================================================================
-- Adds the fields surfaced on the new /settings/edit-profile page that did not
-- have backing columns on public.profiles:
--
--   gender                    TEXT     — optional, free-form selection (NULL = not set)
--   show_threads_badge        BOOLEAN  — default true
--   ai_generated_label        BOOLEAN  — default false
--   show_account_suggestions  BOOLEAN  — default true
--
-- All statements are additive and idempotent (IF NOT EXISTS); existing rows
-- pick up the defaults and no existing data is touched.
-- ============================================================================
SET search_path = public;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS show_threads_badge BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS ai_generated_label BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_account_suggestions BOOLEAN DEFAULT true;
