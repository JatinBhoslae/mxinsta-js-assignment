-- ============================================================================
-- LINKED ACCOUNTS — GENERIC CRUD ALLOWLIST + RLS (2026-12-20)
--
-- Gap: the web app's useLiveRooms.ts (src/hooks/useLiveRooms.ts) reads and
-- writes public.linked_accounts through the MXInsta API client, which maps
-- to GET/POST/DELETE /api/data/:table. linked_accounts was never added to
-- the server's GENERIC_TABLES allowlist, so every call returned
--   404 {"error":"Not found"}
-- and the "Link account" / "Unlink" controls on the live-rooms screen were
-- dead buttons.
--
-- The table also had RLS DISABLED (relrowsecurity = false) and NO policies, so
-- once allowlisted it would have served every user's linked-account rows to
-- any authenticated caller — a cross-account data leak. This migration:
--
--   1. Enables RLS on public.linked_accounts.
--   2. Installs the standard GUC-based policy quartet
--      (public.app_current_user_id() is set by withUser() in server/src/db.ts)
--      so only the PRIMARY account's own rows are visible/writable.
--   3. Keeps the policy strictly single-table (no joins to profiles/users) to
--      avoid the infinite-recursion class of bug that hit collections.
--
-- Semantics: a row links primary_user_id -> linked_user_id. The caller is the
-- primary account. The linked account's owner is not given a read grant here
-- because the feature's UI is "your linked accounts", matching the web hook's
-- `.eq('primary_user_id', user?.id)` filter. The linked user can still see
-- the link from their own profile surface via the dedicated routes.
-- ============================================================================
SET search_path = public;

ALTER TABLE public.linked_accounts ENABLE ROW LEVEL SECURITY;

-- Drop any previously-installed policies so this migration is idempotent.
DROP POLICY IF EXISTS linked_accounts_select ON public.linked_accounts;
DROP POLICY IF EXISTS linked_accounts_insert ON public.linked_accounts;
DROP POLICY IF EXISTS linked_accounts_update ON public.linked_accounts;
DROP POLICY IF EXISTS linked_accounts_delete ON public.linked_accounts;

CREATE POLICY linked_accounts_select ON public.linked_accounts
  FOR SELECT
  USING (primary_user_id = public.app_current_user_id());

CREATE POLICY linked_accounts_insert ON public.linked_accounts
  FOR INSERT
  WITH CHECK (primary_user_id = public.app_current_user_id());

CREATE POLICY linked_accounts_update ON public.linked_accounts
  FOR UPDATE
  USING (primary_user_id = public.app_current_user_id())
  WITH CHECK (primary_user_id = public.app_current_user_id());

CREATE POLICY linked_accounts_delete ON public.linked_accounts
  FOR DELETE
  USING (primary_user_id = public.app_current_user_id());

-- ---------------------------------------------------------------------------
-- Integrity. The live table already carries
--   linked_accounts_primary_user_id_fkey  FK (primary_user_id) -> users(id)
--   linked_accounts_linked_user_id_fkey   FK (linked_user_id)  -> users(id)
--   linked_accounts_primary_user_id_linked_user_id_key UNIQUE(primary, linked)
-- so the FK/UNIQUE guards below are only added when genuinely absent — matched
-- by constraint DEFINITION, not by name, so re-running against a database that
-- already has them (under any name) never creates a duplicate constraint.
-- The table is empty today, so adding the self-link CHECK loses no data.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.linked_accounts'::regclass
      AND contype = 'f'
      AND pg_get_constraintdef(oid) LIKE '%FOREIGN KEY (primary_user_id)%'
  ) THEN
    ALTER TABLE public.linked_accounts
      ADD CONSTRAINT linked_accounts_primary_fkey
      FOREIGN KEY (primary_user_id) REFERENCES public.users(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.linked_accounts'::regclass
      AND contype = 'f'
      AND pg_get_constraintdef(oid) LIKE '%FOREIGN KEY (linked_user_id)%'
  ) THEN
    ALTER TABLE public.linked_accounts
      ADD CONSTRAINT linked_accounts_linked_fkey
      FOREIGN KEY (linked_user_id) REFERENCES public.users(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.linked_accounts'::regclass
      AND contype = 'u'
      AND pg_get_constraintdef(oid) LIKE '%UNIQUE (primary_user_id, linked_user_id)%'
  ) THEN
    ALTER TABLE public.linked_accounts
      ADD CONSTRAINT linked_accounts_unique_pair
      UNIQUE (primary_user_id, linked_user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.linked_accounts'::regclass
      AND pg_get_constraintdef(oid) LIKE '%primary_user_id <> linked_user_id%'
  ) THEN
    ALTER TABLE public.linked_accounts
      ADD CONSTRAINT linked_accounts_no_self_link
      CHECK (primary_user_id <> linked_user_id);
  END IF;
END $$;

-- Index the FK columns for the join in the linked-accounts list query.
CREATE INDEX IF NOT EXISTS linked_accounts_primary_idx
  ON public.linked_accounts (primary_user_id);
CREATE INDEX IF NOT EXISTS linked_accounts_linked_idx
  ON public.linked_accounts (linked_user_id);
