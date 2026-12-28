-- 20261221092000_promotions_spend_precision.sql
-- P0: CPM ad spend silently vanished from promotions.spent.
--
-- Root cause: record_ad_event charges bid_amount / 1000.0 per impression
-- (2.50 CPM -> 0.0025 each), but promotions.spent was NUMERIC(10,2). Postgres
-- rounds to 2 decimal places on every `spent = spent + cost` assignment, so
-- 0.0025 became 0.00 and spent stayed 0 forever while the wallet ledger
-- (unqualified numeric) correctly debited. Budget caps therefore never tripped
-- and advertisers overspent invisibly.
--
-- Fix (option a): widen spent/budget/daily_budget to NUMERIC(12,4) so sub-cent
-- accrual survives. Scale is widened only on these three columns — integer
-- budget entry is unaffected and existing values are preserved exactly.
-- 12 digits of integer part still holds ~$999 billion, far above any cap.
--
-- Idempotent: ALTER TYPE on an already-widened column is a no-op.

ALTER TABLE public.promotions
  ALTER COLUMN budget TYPE NUMERIC(12, 4),
  ALTER COLUMN spent TYPE NUMERIC(12, 4),
  ALTER COLUMN daily_budget TYPE NUMERIC(12, 4);