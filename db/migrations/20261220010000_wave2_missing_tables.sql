-- Wave 2 schema completion: tables the mobile app depends on that were never
-- created in the live Express/Postgres schema. All ADDITIVE and idempotent.
-- Sources: column shapes derived from mxinsta-app hooks:
--   useInteractionPrivacy.ts (user_preferences, profile_mutes, profile_restricts)
--   useDataPrefs.ts (user_preferences)
--   push-notifications.tsx (user_preferences notif_* flags)
--   useDMFolders.ts (dm_folders)
--   useSavedReplies.ts (saved_replies)
--   useKyc.ts + payouts.tsx (kyc)
--   usePayouts.ts (payouts)
--   useFamilyCenter.ts + family-center.tsx (family_settings, family_links)
--   creator-marketplace.tsx (marketplace_offers)
--   useMessages.ts (messages.duration_ms for voice messages)

-- ============================================================================
-- user_preferences: per-user interaction / data / notification preferences
-- ============================================================================
CREATE TABLE IF NOT EXISTS user_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hide_like_counts BOOLEAN NOT NULL DEFAULT FALSE,
  allow_tags_from TEXT NOT NULL DEFAULT 'everyone',
  allow_mentions_from TEXT NOT NULL DEFAULT 'everyone',
  allow_messages_from TEXT NOT NULL DEFAULT 'everyone',
  data_saver BOOLEAN NOT NULL DEFAULT FALSE,
  highest_quality BOOLEAN NOT NULL DEFAULT FALSE,
  link_history_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  notif_likes BOOLEAN NOT NULL DEFAULT TRUE,
  notif_comments BOOLEAN NOT NULL DEFAULT TRUE,
  notif_follows BOOLEAN NOT NULL DEFAULT TRUE,
  notif_messages BOOLEAN NOT NULL DEFAULT TRUE,
  notif_live BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- profile_mutes: mute another user's posts/stories/notes
-- ============================================================================
CREATE TABLE IF NOT EXISTS profile_mutes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  muter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mute_posts BOOLEAN NOT NULL DEFAULT TRUE,
  mute_stories BOOLEAN NOT NULL DEFAULT TRUE,
  mute_notes BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (muter_id, muted_id),
  CHECK (muter_id <> muted_id)
);
CREATE INDEX IF NOT EXISTS idx_profile_mutes_muter ON profile_mutes(muter_id);

-- ============================================================================
-- profile_restricts: restricted accounts (IG "restrict")
-- ============================================================================
CREATE TABLE IF NOT EXISTS profile_restricts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restricter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restricted_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restricter_id, restricted_id),
  CHECK (restricter_id <> restricted_id)
);
CREATE INDEX IF NOT EXISTS idx_profile_restricts_restricter ON profile_restricts(restricter_id);

-- ============================================================================
-- dm_folders: per-user conversation folder assignments
-- ============================================================================
CREATE TABLE IF NOT EXISTS dm_folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  folder TEXT NOT NULL DEFAULT 'general'
    CHECK (folder IN ('primary', 'general', 'requests')),
  name TEXT,
  type TEXT NOT NULL DEFAULT 'custom',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS idx_dm_folders_user ON dm_folders(user_id);

-- ============================================================================
-- saved_replies: quick-reply snippets for DMs
-- ============================================================================
CREATE TABLE IF NOT EXISTS saved_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shortcut TEXT,
  body TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_saved_replies_user ON saved_replies(user_id);

-- ============================================================================
-- kyc: identity verification submissions (payouts flow)
-- ============================================================================
CREATE TABLE IF NOT EXISTS kyc (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name TEXT,
  country TEXT,
  document_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_kyc_user ON kyc(user_id);

-- ============================================================================
-- payouts: creator payout requests
-- ============================================================================
CREATE TABLE IF NOT EXISTS payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  method_type TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'paid', 'failed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payouts_user ON payouts(user_id);

-- ============================================================================
-- family_settings: guardian daily time limits
-- ============================================================================
CREATE TABLE IF NOT EXISTS family_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  daily_limit_minutes INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- family_links: guardian -> teen account links
-- ============================================================================
CREATE TABLE IF NOT EXISTS family_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guardian_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  teen_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  teen_username TEXT,
  display_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'linked', 'removed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (guardian_id, teen_user_id)
);
CREATE INDEX IF NOT EXISTS idx_family_links_guardian ON family_links(guardian_id);

-- ============================================================================
-- marketplace_offers: brand <-> creator collaboration offers
-- ============================================================================
CREATE TABLE IF NOT EXISTS marketplace_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID REFERENCES users(id) ON DELETE CASCADE,
  creator_id UUID REFERENCES users(id) ON DELETE CASCADE,
  message TEXT,
  rate NUMERIC(12, 2),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'accepted', 'declined', 'completed', 'withdrawn')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_marketplace_offers_brand ON marketplace_offers(brand_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_offers_creator ON marketplace_offers(creator_id);

-- ============================================================================
-- messages.duration_ms: voice message duration (mobile useVoiceMessageRecorder)
-- ============================================================================
ALTER TABLE messages ADD COLUMN IF NOT EXISTS duration_ms INTEGER;

-- ============================================================================
-- push_tokens: Expo push tokens for mobile push delivery (wave 2 item 11)
-- ============================================================================
CREATE TABLE IF NOT EXISTS push_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  platform TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens(user_id);
-- ============================================================================
-- LIVE-DB RECONCILIATION NOTE (2026-12-20, applied to production mxinsta DB)
-- ----------------------------------------------------------------------------
-- On the live production DB, 8 of the tables above ALREADY EXISTED (owned by
-- `postgres`, RLS-enabled, full CRUD granted to the `mxinsta` app role):
--   user_preferences, profile_mutes, profile_restricts, dm_folders,
--   saved_replies, family_settings, family_links, marketplace_offers
-- and `messages.duration_ms` already existed. The CREATE TABLE IF NOT EXISTS
-- statements above are therefore no-ops against production and safe to re-run.
--
-- GENUINELY MISSING and ADDED to production during this wave:
--   kyc, payouts, push_tokens  (+ RLS policies scoping each to
--   app_current_user_id(), role mxinsta, matching the user_preferences pattern)
--
-- The deployed Express server (/www/wwwroot/mxinsta/server, port 4040) was
-- patched to add kyc/payouts/push_tokens to USER_SCOPED_TABLES so the generic
-- RLS-scoped CRUD routes them. Verified live: all three now return 401
-- (auth-gated) rather than 404 (unknown table).
-- ============================================================================
