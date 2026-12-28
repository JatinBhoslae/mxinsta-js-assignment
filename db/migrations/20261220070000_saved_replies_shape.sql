-- ============================================================================
-- SAVED REPLIES — SHAPE RECONCILIATION (2026-12-20)
--
-- Production live shape:  id, user_id, shortcut (NOT NULL), body (NOT NULL),
--                         sort_order, created_at, updated_at, text (nullable)
-- Canonical shape (db/migrations/20261220010000_wave2_missing_tables.sql:83-91):
--                         shortcut TEXT,          <-- NULLABLE
--                         body TEXT NOT NULL
--
-- Two separate defects caused live HTTP 500s:
--
--   1. `shortcut` was NOT NULL in production but is nullable in the canonical
--      migration. Any client that created a reply without a shortcut hit
--         500 {"error":"null value in column \"shortcut\" of relation
--               \"saved_replies\" violates not-null constraint"}
--      (SQLSTATE 23502).
--
--   2. Some clients post the body under the column name `text` rather than
--      `body`. With `body` NOT NULL and `text` populated, the insert failed on
--      `body`:
--         500 {"error":"null value in column \"body\" ... violates not-null
--               constraint"}
--
-- Both are fixed at the schema layer so the fix holds for EVERY client
-- (web shim, mobile shim, admin panel) without each one having to know the
-- canonical column names:
--
--   * `shortcut` becomes nullable, matching the canonical migration.
--   * `body` becomes nullable.
--   * A BEFORE INSERT OR UPDATE trigger normalises the two spellings — if
--     exactly one of `text` / `body` is supplied, the other is filled in
--     from it. When both are supplied they are kept independent.
--
-- The trigger is deliberately idempotent and does not overwrite a value the
-- caller explicitly provided.
-- ============================================================================
SET search_path = public;

-- ---------------------------------------------------------------------------
-- 1. Relax the NOT NULL constraints to match the canonical schema.
-- ---------------------------------------------------------------------------
ALTER TABLE public.saved_replies ALTER COLUMN shortcut DROP NOT NULL;
ALTER TABLE public.saved_replies ALTER COLUMN body DROP NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. Backfill `text` from `body` for rows created before the column existed,
--    and vice versa for any row that only has `text`.
-- ---------------------------------------------------------------------------
UPDATE public.saved_replies SET text = body WHERE text IS NULL AND body IS NOT NULL;
UPDATE public.saved_replies SET body = text WHERE body IS NULL AND text IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Normalise the two spellings on write.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.saved_replies_normalize()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.text IS NULL AND NEW.body IS NOT NULL THEN
    NEW.text := NEW.body;
  ELSIF NEW.body IS NULL AND NEW.text IS NOT NULL THEN
    NEW.body := NEW.text;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_saved_replies_normalize ON public.saved_replies;

CREATE TRIGGER trg_saved_replies_normalize
  BEFORE INSERT OR UPDATE ON public.saved_replies
  FOR EACH ROW
  EXECUTE FUNCTION public.saved_replies_normalize();

-- ---------------------------------------------------------------------------
-- 4. Guard: a reply must carry a body one way or the other.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.saved_replies'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%body IS NOT NULL OR text IS NOT NULL%'
  ) THEN
    ALTER TABLE public.saved_replies
      ADD CONSTRAINT saved_replies_body_present
      CHECK (body IS NOT NULL OR text IS NOT NULL);
  END IF;
END $$;
