-- ============================================================================
-- MXInsta - Consolidated PostgreSQL Schema
-- Portable schema for plain PostgreSQL 16
-- ============================================================================

-- ============================================================================
-- EXTENSIONS
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- ENUMS
-- ============================================================================
CREATE TYPE public.account_type AS ENUM ('personal', 'creator', 'business');
CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');

-- ============================================================================
-- USERS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  email_verified BOOLEAN DEFAULT false,
  mfa_enabled BOOLEAN DEFAULT false,
  mfa_secret TEXT,
  mfa_factor_id UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  last_sign_in_at TIMESTAMPTZ
);

-- ============================================================================
-- PROFILES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  bio TEXT,
  is_verified BOOLEAN DEFAULT false,
  is_private BOOLEAN DEFAULT false,
  account_type account_type DEFAULT 'personal',
  posts_count INTEGER DEFAULT 0,
  followers_count INTEGER DEFAULT 0,
  following_count INTEGER DEFAULT 0,
  creator_category TEXT,
  business_category TEXT DEFAULT NULL,
  website_url TEXT DEFAULT NULL,
  is_verified_subscriber BOOLEAN NOT NULL DEFAULT false,
  verified_since TIMESTAMPTZ,
  is_suspended BOOLEAN NOT NULL DEFAULT false,
  language TEXT NOT NULL DEFAULT 'en',
  region TEXT,
  verification_status TEXT NOT NULL DEFAULT 'none',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================================
-- PROFILE_PRIVATE TABLE (sensitive PII)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profile_private (
  user_id UUID NOT NULL PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  phone_number TEXT,
  date_of_birth DATE,
  business_email TEXT,
  business_phone TEXT,
  business_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- USER_ROLES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

-- ============================================================================
-- POSTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  caption TEXT,
  location TEXT,
  likes_count INTEGER DEFAULT 0,
  comments_count INTEGER DEFAULT 0,
  views_count INTEGER DEFAULT 0,
  reach_count INTEGER DEFAULT 0,
  is_premium BOOLEAN NOT NULL DEFAULT false,
  premium_price NUMERIC NOT NULL DEFAULT 0,
  comments_disabled BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================================
-- POST_IMAGES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.post_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================================
-- STORIES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  media_url TEXT NOT NULL,
  media_type TEXT DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
  duration INTEGER DEFAULT 5,
  expires_at TIMESTAMPTZ DEFAULT (now() + interval '24 hours'),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================================
-- REELS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  video_url TEXT NOT NULL,
  thumbnail_url TEXT,
  caption TEXT,
  audio_name TEXT,
  audio_artist TEXT,
  likes_count INTEGER DEFAULT 0,
  comments_count INTEGER DEFAULT 0,
  shares_count INTEGER DEFAULT 0,
  views_count INTEGER DEFAULT 0,
  is_premium BOOLEAN NOT NULL DEFAULT false,
  premium_price NUMERIC NOT NULL DEFAULT 0,
  comments_disabled BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================================
-- LIKES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.likes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT likes_target_check CHECK (
    (post_id IS NOT NULL AND reel_id IS NULL) OR
    (post_id IS NULL AND reel_id IS NOT NULL)
  ),
  UNIQUE (user_id, post_id),
  UNIQUE (user_id, reel_id)
);

-- ============================================================================
-- SAVES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.saves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT saves_target_check CHECK (
    (post_id IS NOT NULL AND reel_id IS NULL) OR
    (post_id IS NULL AND reel_id IS NOT NULL)
  ),
  UNIQUE (user_id, post_id),
  UNIQUE (user_id, reel_id)
);

-- ============================================================================
-- COMMENTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  likes_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT comments_target_check CHECK (
    (post_id IS NOT NULL AND reel_id IS NULL) OR
    (post_id IS NULL AND reel_id IS NOT NULL)
  )
);

-- ============================================================================
-- FOLLOWS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.follows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  follower_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (follower_id, following_id),
  CHECK (follower_id != following_id)
);

-- ============================================================================
-- FOLLOW_REQUESTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.follow_requests (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  requester_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  target_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(requester_id, target_id)
);

-- ============================================================================
-- STORY_VIEWS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.story_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id UUID NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  viewer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (story_id, viewer_id)
);

-- ============================================================================
-- HIGHLIGHTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.highlights (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cover_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- HIGHLIGHT_STORIES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.highlight_stories (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  highlight_id UUID NOT NULL REFERENCES public.highlights(id) ON DELETE CASCADE,
  story_id UUID NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(highlight_id, story_id)
);

-- ============================================================================
-- CONVERSATIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- CONVERSATION_PARTICIPANTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.conversation_participants (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(conversation_id, user_id)
);

-- ============================================================================
-- MESSAGES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ
);

-- ============================================================================
-- NOTIFICATIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('follow', 'like', 'comment', 'follow_request', 'scheduled_published', 'scheduled_failed')),
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  comment_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- PROMOTIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.promotions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  budget NUMERIC(12, 4) NOT NULL DEFAULT 0,
  spent NUMERIC(12, 4) NOT NULL DEFAULT 0,
  daily_budget NUMERIC(12, 4),
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ,
  target_audience JSONB DEFAULT '{}',
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  reach INTEGER NOT NULL DEFAULT 0,
  bid_type TEXT NOT NULL DEFAULT 'cpc' CHECK (bid_type IN ('cpc','cpm')),
  bid_amount NUMERIC NOT NULL DEFAULT 0.50,
  is_paused BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT promotion_content_check CHECK (post_id IS NOT NULL OR reel_id IS NOT NULL)
);

-- ============================================================================
-- SCHEDULED_POSTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scheduled_posts (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_type TEXT NOT NULL DEFAULT 'post' CHECK (post_type IN ('post', 'reel')),
  caption TEXT,
  location TEXT,
  media_urls TEXT[] NOT NULL DEFAULT '{}',
  scheduled_for TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'published', 'failed', 'cancelled')),
  published_post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
  published_reel_id UUID REFERENCES public.reels(id) ON DELETE SET NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_retry_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- PRODUCTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.products (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  compare_at_price NUMERIC(10,2),
  currency TEXT NOT NULL DEFAULT 'USD',
  inventory_count INTEGER NOT NULL DEFAULT 0,
  is_available BOOLEAN NOT NULL DEFAULT true,
  category TEXT,
  tags TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- PRODUCT_IMAGES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.product_images (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- ORDERS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  buyer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  shipping_address JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- ORDER_ITEMS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- ORDER_FEES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.order_fees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  platform_fee NUMERIC NOT NULL,
  seller_payout NUMERIC NOT NULL,
  payout_status TEXT NOT NULL DEFAULT 'pending' CHECK (payout_status IN ('pending','paid')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- POST_PRODUCT_TAGS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.post_product_tags (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  x_position NUMERIC(5,2) DEFAULT 50,
  y_position NUMERIC(5,2) DEFAULT 50,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(post_id, product_id)
);

-- ============================================================================
-- CART_ITEMS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, product_id)
);

-- ============================================================================
-- REPORTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('post','reel','comment','user')),
  target_id UUID NOT NULL,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_review','escalated','resolved','dismissed')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  resolved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  assigned_to UUID REFERENCES public.users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ,
  resolution_note TEXT,
  action_taken TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- REPORT_NOTES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.report_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- ADMIN_AUDIT_LOG TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- WALLETS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  balance NUMERIC NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- WALLET_TRANSACTIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount NUMERIC NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('topup','purchase','payout','fee','earnings','refund','gift_sent','gift_received','subscription','ad_spend')),
  ref_type TEXT,
  ref_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- SUBSCRIPTION_TIERS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.subscription_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price NUMERIC NOT NULL,
  perks JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- SUBSCRIPTIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscriber_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  creator_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  tier TEXT NOT NULL CHECK (tier IN ('verified','creator')),
  tier_id UUID,
  price NUMERIC NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled','expired')),
  current_period_end TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(subscriber_id, creator_id, tier)
);

-- ============================================================================
-- GIFTS_CATALOG TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.gifts_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  price NUMERIC NOT NULL,
  value_to_creator NUMERIC NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- GIFT_TRANSACTIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.gift_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  gift_id UUID NOT NULL REFERENCES public.gifts_catalog(id) ON DELETE CASCADE,
  context_type TEXT NOT NULL CHECK (context_type IN ('live','reel','post')),
  context_id UUID,
  amount NUMERIC NOT NULL,
  creator_earnings NUMERIC NOT NULL,
  platform_fee NUMERIC NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- CREATOR_EARNINGS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.creator_earnings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('subs','gifts','bonuses','shop')),
  amount NUMERIC NOT NULL,
  ref_id UUID,
  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- REELS_BONUSES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reels_bonuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id UUID NOT NULL REFERENCES public.reels(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  views_threshold INTEGER NOT NULL,
  amount NUMERIC NOT NULL,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(reel_id, views_threshold)
);

-- ============================================================================
-- AD_EVENTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ad_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  promotion_id UUID NOT NULL REFERENCES public.promotions(id) ON DELETE CASCADE,
  viewer_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('impression','click')),
  cost NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- LIVE_STREAMS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.live_streams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT,
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live','ended')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  viewers_peak INTEGER NOT NULL DEFAULT 0,
  replay_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- LIVE_PRODUCTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.live_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  live_id UUID NOT NULL REFERENCES public.live_streams(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(live_id, product_id)
);

-- ============================================================================
-- LIVE_CHAT_MESSAGES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.live_chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  live_id UUID NOT NULL REFERENCES public.live_streams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  text TEXT NOT NULL CHECK (char_length(text) BETWEEN 1 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- LIVE_CHAT_BANS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.live_chat_bans (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  live_id UUID NOT NULL REFERENCES public.live_streams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  banned_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (live_id, user_id)
);

-- ============================================================================
-- VERIFICATION_REQUESTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.verification_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  known_as TEXT,
  category TEXT NOT NULL,
  country TEXT,
  document_url TEXT,
  links TEXT[] NOT NULL DEFAULT '{}',
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewer_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  review_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- PLATFORM_PLANS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.platform_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  billing_period TEXT NOT NULL DEFAULT 'monthly',
  badge_type TEXT NOT NULL DEFAULT 'verified',
  features TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- USER_FAVORITES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  favorite_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, favorite_user_id),
  CHECK (user_id != favorite_user_id)
);

-- ============================================================================
-- POST_TAGS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.post_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  tagged_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tagger_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  x NUMERIC,
  y NUMERIC,
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (post_id IS NOT NULL OR reel_id IS NOT NULL)
);

-- ============================================================================
-- MENTIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.mentions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mentioned_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  comment_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- REPOSTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reposts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, post_id),
  UNIQUE (user_id, reel_id),
  CHECK (post_id IS NOT NULL OR reel_id IS NOT NULL)
);

-- ============================================================================
-- HELP_ARTICLES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.help_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'general',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en',
  is_published BOOLEAN NOT NULL DEFAULT true,
  views_count INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- SUPPORT_TICKETS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  priority TEXT NOT NULL DEFAULT 'normal',
  assignee_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- SUPPORT_TICKET_MESSAGES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  is_staff BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- APP_SETTINGS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.app_settings (
  id BOOLEAN PRIMARY KEY DEFAULT true,
  demo_mode BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT app_settings_singleton CHECK (id)
);

-- ============================================================================
-- INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_user_status ON public.scheduled_posts(user_id, status);
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_scheduled_for ON public.scheduled_posts(scheduled_for) WHERE status = 'scheduled';
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_retry ON public.scheduled_posts (status, retry_count, last_retry_at) WHERE status = 'failed';
CREATE INDEX IF NOT EXISTS idx_products_user_id ON public.products(user_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products(category);
CREATE INDEX IF NOT EXISTS idx_orders_buyer_id ON public.orders(buyer_id);
CREATE INDEX IF NOT EXISTS idx_orders_seller_id ON public.orders(seller_id);
CREATE INDEX IF NOT EXISTS idx_post_product_tags_post_id ON public.post_product_tags(post_id);
CREATE INDEX IF NOT EXISTS idx_post_product_tags_product_id ON public.post_product_tags(product_id);
CREATE INDEX IF NOT EXISTS idx_reports_status ON public.reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status_idx ON public.reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_assigned_to_idx ON public.reports(assigned_to);
CREATE INDEX IF NOT EXISTS idx_reports_target_idx ON public.reports(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created_at_idx ON public.admin_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_admin_id_idx ON public.admin_audit_log (admin_id);
CREATE INDEX IF NOT EXISTS idx_wallet_txns_user ON public.wallet_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gift_tx_recipient ON public.gift_transactions(recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_creator_earnings ON public.creator_earnings(creator_id, status);
CREATE INDEX IF NOT EXISTS idx_ad_events_promo ON public.ad_events(promotion_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_live_chat_live_created ON public.live_chat_messages(live_id, created_at);

-- ============================================================================
-- FUNCTIONS
-- ============================================================================

-- Update updated_at column trigger function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create profile for user (callable by app)
CREATE OR REPLACE FUNCTION public.create_profile_for_user(p_user_id UUID, p_email TEXT, p_username TEXT, p_display_name TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username TEXT;
  v_display_name TEXT;
  profile_id UUID;
BEGIN
  v_username := COALESCE(p_username, 'user_' || substr(p_user_id::text, 1, 8));
  v_display_name := COALESCE(p_display_name, p_email, 'New User');

  INSERT INTO public.profiles (user_id, username, display_name, avatar_url)
  VALUES (
    p_user_id,
    v_username,
    v_display_name,
    'https://api.dicebear.com/7.x/avataaars/svg?seed=' || v_username
  )
  RETURNING id INTO profile_id;

  RETURN profile_id;
END;
$$;

-- Notification triggers
CREATE OR REPLACE FUNCTION public.notify_on_follow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.follower_id != NEW.following_id THEN
    INSERT INTO public.notifications (user_id, actor_id, type)
    VALUES (NEW.following_id, NEW.follower_id, 'follow');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_like()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  post_owner_id UUID;
BEGIN
  IF NEW.post_id IS NOT NULL THEN
    SELECT user_id INTO post_owner_id FROM public.posts WHERE id = NEW.post_id;
    IF post_owner_id IS NOT NULL AND post_owner_id != NEW.user_id THEN
      INSERT INTO public.notifications (user_id, actor_id, type, post_id)
      VALUES (post_owner_id, NEW.user_id, 'like', NEW.post_id);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_comment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  post_owner_id UUID;
BEGIN
  IF NEW.post_id IS NOT NULL THEN
    SELECT user_id INTO post_owner_id FROM public.posts WHERE id = NEW.post_id;
    IF post_owner_id IS NOT NULL AND post_owner_id != NEW.user_id THEN
      INSERT INTO public.notifications (user_id, actor_id, type, post_id, comment_id)
      VALUES (post_owner_id, NEW.user_id, 'comment', NEW.post_id, NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_follow_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.requester_id != NEW.target_id THEN
    INSERT INTO public.notifications (user_id, actor_id, type)
    VALUES (NEW.target_id, NEW.requester_id, 'follow_request');
  END IF;
  RETURN NEW;
END;
$$;

-- Create conversation with participant (adapted to accept user_id)
CREATE OR REPLACE FUNCTION public.create_conversation_with_participant(p_user_id UUID, p_other_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing_conversation_id UUID;
  new_conversation_id UUID;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'User ID is required';
  END IF;

  IF p_other_user_id IS NULL THEN
    RAISE EXCEPTION 'Recipient is required';
  END IF;

  IF p_other_user_id = p_user_id THEN
    RAISE EXCEPTION 'Cannot create a conversation with yourself';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_other_user_id) THEN
    RAISE EXCEPTION 'Recipient not found';
  END IF;

  SELECT cp1.conversation_id INTO existing_conversation_id
  FROM public.conversation_participants cp1
  JOIN public.conversation_participants cp2
    ON cp2.conversation_id = cp1.conversation_id
  WHERE cp1.user_id = p_user_id
    AND cp2.user_id = p_other_user_id
  LIMIT 1;

  IF existing_conversation_id IS NOT NULL THEN
    RETURN existing_conversation_id;
  END IF;

  INSERT INTO public.conversations DEFAULT VALUES
  RETURNING id INTO new_conversation_id;

  INSERT INTO public.conversation_participants (conversation_id, user_id)
  VALUES
    (new_conversation_id, p_user_id),
    (new_conversation_id, p_other_user_id);

  RETURN new_conversation_id;
END;
$$;

-- Has role function
CREATE OR REPLACE FUNCTION public.has_role(p_user_id UUID, p_role app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user_id AND role = p_role)
$$;

-- Is demo mode function
CREATE OR REPLACE FUNCTION public.is_demo_mode()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT demo_mode FROM public.app_settings WHERE id), false)
$$;

-- Block delete in demo mode function
CREATE OR REPLACE FUNCTION public.block_delete_in_demo_mode()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(current_setting('app.bypass_demo_guard', true), '') = 'on' THEN
    RETURN OLD;
  END IF;
  IF public.is_demo_mode() THEN
    RAISE EXCEPTION 'Demo mode is on: deleting % is disabled', TG_TABLE_NAME
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$;

-- Ensure wallet function
CREATE OR REPLACE FUNCTION public.ensure_wallet(p_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE wid UUID;
BEGIN
  INSERT INTO public.wallets(user_id) VALUES(p_user_id)
  ON CONFLICT (user_id) DO NOTHING;
  SELECT id INTO wid FROM public.wallets WHERE user_id = p_user_id;
  RETURN wid;
END;
$$;

-- Wallet topup function (adapted to accept user_id)
CREATE OR REPLACE FUNCTION public.wallet_topup(p_user_id UUID, p_amount NUMERIC)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE newbal NUMERIC;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'User ID is required'; END IF;
  IF p_amount <= 0 OR p_amount > 10000 THEN RAISE EXCEPTION 'Invalid amount'; END IF;
  PERFORM ensure_wallet(p_user_id);
  UPDATE public.wallets SET balance = balance + p_amount WHERE user_id = p_user_id RETURNING balance INTO newbal;
  INSERT INTO public.wallet_transactions(user_id, amount, type, metadata)
    VALUES(p_user_id, p_amount, 'topup', jsonb_build_object('simulated', true));
  RETURN newbal;
END;
$$;

-- Purchase gift function (adapted to accept user_id)
CREATE OR REPLACE FUNCTION public.purchase_gift(p_user_id UUID, p_recipient_id UUID, p_gift_id UUID, p_context_type TEXT, p_context_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE g RECORD; bal NUMERIC; gtx_id UUID;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'User ID is required'; END IF;
  IF p_user_id = p_recipient_id THEN RAISE EXCEPTION 'Cannot gift yourself'; END IF;
  SELECT * INTO g FROM public.gifts_catalog WHERE id = p_gift_id AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gift not available'; END IF;
  PERFORM ensure_wallet(p_user_id); PERFORM ensure_wallet(p_recipient_id);
  SELECT balance INTO bal FROM public.wallets WHERE user_id = p_user_id FOR UPDATE;
  IF bal < g.price THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
  UPDATE public.wallets SET balance = balance - g.price WHERE user_id = p_user_id;
  UPDATE public.wallets SET balance = balance + g.value_to_creator WHERE user_id = p_recipient_id;
  INSERT INTO public.gift_transactions(sender_id, recipient_id, gift_id, context_type, context_id, amount, creator_earnings, platform_fee)
    VALUES(p_user_id, p_recipient_id, p_gift_id, p_context_type, p_context_id, g.price, g.value_to_creator, g.price - g.value_to_creator)
    RETURNING id INTO gtx_id;
  INSERT INTO public.wallet_transactions(user_id, amount, type, ref_type, ref_id)
    VALUES(p_user_id, -g.price, 'gift_sent', 'gift', gtx_id),
          (p_recipient_id, g.value_to_creator, 'gift_received', 'gift', gtx_id);
  INSERT INTO public.creator_earnings(creator_id, source, amount, ref_id)
    VALUES(p_recipient_id, 'gifts', g.value_to_creator, gtx_id);
  RETURN gtx_id;
END;
$$;

-- Subscribe to verified function (adapted to accept user_id)
CREATE OR REPLACE FUNCTION public.subscribe_verified(p_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE price NUMERIC := 11.99; bal NUMERIC; sid UUID;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'User ID is required'; END IF;
  PERFORM ensure_wallet(p_user_id);
  SELECT balance INTO bal FROM public.wallets WHERE user_id = p_user_id FOR UPDATE;
  IF bal < price THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
  UPDATE public.wallets SET balance = balance - price WHERE user_id = p_user_id;
  INSERT INTO public.subscriptions(subscriber_id, creator_id, tier, price, current_period_end)
    VALUES(p_user_id, NULL, 'verified', price, now() + interval '30 days')
    ON CONFLICT (subscriber_id, creator_id, tier) DO UPDATE
      SET status='active', current_period_end = now() + interval '30 days', price = excluded.price, updated_at = now()
    RETURNING id INTO sid;
  UPDATE public.profiles SET is_verified_subscriber = true, is_verified = true, verified_since = COALESCE(verified_since, now()) WHERE user_id = p_user_id;
  INSERT INTO public.wallet_transactions(user_id, amount, type, ref_type, ref_id)
    VALUES(p_user_id, -price, 'subscription', 'verified', sid);
  RETURN sid;
END;
$$;

-- Subscribe to creator function (adapted to accept user_id)
CREATE OR REPLACE FUNCTION public.subscribe_to_creator(p_user_id UUID, p_creator_id UUID, p_tier_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE t RECORD; bal NUMERIC; sid UUID; payout NUMERIC;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'User ID is required'; END IF;
  IF p_user_id = p_creator_id THEN RAISE EXCEPTION 'Cannot subscribe to yourself'; END IF;
  SELECT * INTO t FROM public.subscription_tiers WHERE id = p_tier_id AND creator_id = p_creator_id AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tier not found'; END IF;
  PERFORM ensure_wallet(p_user_id); PERFORM ensure_wallet(p_creator_id);
  SELECT balance INTO bal FROM public.wallets WHERE user_id = p_user_id FOR UPDATE;
  IF bal < t.price THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
  payout := round(t.price * 0.70, 2);
  UPDATE public.wallets SET balance = balance - t.price WHERE user_id = p_user_id;
  UPDATE public.wallets SET balance = balance + payout WHERE user_id = p_creator_id;
  INSERT INTO public.subscriptions(subscriber_id, creator_id, tier, tier_id, price, current_period_end)
    VALUES(p_user_id, p_creator_id, 'creator', p_tier_id, t.price, now() + interval '30 days')
    ON CONFLICT (subscriber_id, creator_id, tier) DO UPDATE
      SET status='active', tier_id=excluded.tier_id, price=excluded.price, current_period_end=now()+interval '30 days', updated_at=now()
    RETURNING id INTO sid;
  INSERT INTO public.wallet_transactions(user_id, amount, type, ref_type, ref_id) VALUES
    (p_user_id, -t.price, 'subscription', 'creator_sub', sid),
    (p_creator_id, payout, 'earnings', 'creator_sub', sid);
  INSERT INTO public.creator_earnings(creator_id, source, amount, ref_id) VALUES(p_creator_id, 'subs', payout, sid);
  RETURN sid;
END;
$$;

-- Record ad event function (adapted to accept user_id)
CREATE OR REPLACE FUNCTION public.record_ad_event(p_user_id UUID, p_promotion_id UUID, p_event_type TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE p RECORD; cost NUMERIC := 0; eid UUID; bal NUMERIC;
BEGIN
  SELECT * INTO p FROM public.promotions WHERE id = p_promotion_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Promotion not found'; END IF;
  IF p.is_paused OR p.status <> 'active' THEN RETURN NULL; END IF;
  IF p_event_type = 'click' AND p.bid_type = 'cpc' THEN cost := p.bid_amount;
  ELSIF p_event_type = 'impression' AND p.bid_type = 'cpm' THEN cost := p.bid_amount / 1000.0;
  END IF;
  IF cost > 0 THEN
    PERFORM ensure_wallet(p.user_id);
    SELECT balance INTO bal FROM public.wallets WHERE user_id = p.user_id FOR UPDATE;
    IF bal < cost THEN
      UPDATE public.promotions SET is_paused = true WHERE id = p_promotion_id;
      cost := 0;
    ELSE
      UPDATE public.wallets SET balance = balance - cost WHERE user_id = p.user_id;
      UPDATE public.promotions SET spent = spent + cost,
        impressions = impressions + CASE WHEN p_event_type='impression' THEN 1 ELSE 0 END,
        clicks = clicks + CASE WHEN p_event_type='click' THEN 1 ELSE 0 END
        WHERE id = p_promotion_id;
      INSERT INTO public.wallet_transactions(user_id, amount, type, ref_type, ref_id)
        VALUES(p.user_id, -cost, 'ad_spend', 'promotion', p_promotion_id);
    END IF;
  ELSE
    UPDATE public.promotions SET
      impressions = impressions + CASE WHEN p_event_type='impression' THEN 1 ELSE 0 END,
      clicks = clicks + CASE WHEN p_event_type='click' THEN 1 ELSE 0 END
      WHERE id = p_promotion_id;
  END IF;
  INSERT INTO public.ad_events(promotion_id, viewer_id, event_type, cost)
    VALUES(p_promotion_id, p_user_id, p_event_type, cost) RETURNING id INTO eid;
  RETURN eid;
END;
$$;

-- Order enforcement functions
CREATE OR REPLACE FUNCTION public.enforce_order_insert_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.status := 'pending';
  IF NEW.total_amount IS NULL OR NEW.total_amount < 0 THEN
    RAISE EXCEPTION 'Invalid total_amount';
  END IF;
  NEW.total_amount := 0;
  NEW.created_at := now();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_order_update_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.buyer_id IS DISTINCT FROM OLD.buyer_id
     OR NEW.seller_id IS DISTINCT FROM OLD.seller_id
     OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.shipping_address IS DISTINCT FROM OLD.shipping_address
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Only status and updated_at may be modified on existing orders';
  END IF;
  IF NEW.total_amount IS DISTINCT FROM OLD.total_amount AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'total_amount cannot be modified directly';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_order_item_price()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p_price NUMERIC;
BEGIN
  IF NEW.quantity IS NULL OR NEW.quantity <= 0 THEN
    RAISE EXCEPTION 'Invalid quantity';
  END IF;
  SELECT price INTO p_price FROM public.products WHERE id = NEW.product_id;
  IF p_price IS NULL THEN
    RAISE EXCEPTION 'Product not found';
  END IF;
  NEW.unit_price := p_price;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.recalc_order_total()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_order UUID;
  new_total NUMERIC;
BEGIN
  target_order := COALESCE(NEW.order_id, OLD.order_id);
  SELECT COALESCE(SUM(unit_price * quantity), 0)
    INTO new_total
    FROM public.order_items
    WHERE order_id = target_order;
  UPDATE public.orders
    SET total_amount = new_total
    WHERE id = target_order;
  RETURN NULL;
END;
$$;

-- Order fee computation
CREATE OR REPLACE FUNCTION public.compute_order_fee()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE fee NUMERIC; payout NUMERIC;
BEGIN
  fee := round(NEW.total_amount * 0.05, 2);
  payout := NEW.total_amount - fee;
  INSERT INTO public.order_fees(order_id, platform_fee, seller_payout)
    VALUES(NEW.id, fee, payout)
    ON CONFLICT (order_id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- Payout on order complete
CREATE OR REPLACE FUNCTION public.payout_on_order_complete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE f RECORD;
BEGIN
  IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
    SELECT * INTO f FROM public.order_fees WHERE order_id = NEW.id;
    IF FOUND AND f.payout_status = 'pending' THEN
      PERFORM ensure_wallet(NEW.seller_id);
      UPDATE public.wallets SET balance = balance + f.seller_payout WHERE user_id = NEW.seller_id;
      UPDATE public.order_fees SET payout_status = 'paid' WHERE order_id = NEW.id;
      INSERT INTO public.wallet_transactions(user_id, amount, type, ref_type, ref_id)
        VALUES(NEW.seller_id, f.seller_payout, 'earnings', 'order', NEW.id);
      INSERT INTO public.creator_earnings(creator_id, source, amount, ref_id, status, paid_at)
        VALUES(NEW.seller_id, 'shop', f.seller_payout, NEW.id, 'paid', now());
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Live chat ban enforcement
CREATE OR REPLACE FUNCTION public.enforce_live_chat_ban()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.live_chat_bans
    WHERE live_id = NEW.live_id AND user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'You have been banned from this live chat';
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- Updated_at triggers
DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_posts_updated_at ON public.posts;
CREATE TRIGGER update_posts_updated_at BEFORE UPDATE ON public.posts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_conversations_updated_at ON public.conversations;
CREATE TRIGGER update_conversations_updated_at BEFORE UPDATE ON public.conversations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_follow_requests_updated_at ON public.follow_requests;
CREATE TRIGGER update_follow_requests_updated_at BEFORE UPDATE ON public.follow_requests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_highlights_updated_at ON public.highlights;
CREATE TRIGGER update_highlights_updated_at BEFORE UPDATE ON public.highlights FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_promotions_updated_at ON public.promotions;
CREATE TRIGGER update_promotions_updated_at BEFORE UPDATE ON public.promotions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_scheduled_posts_updated_at ON public.scheduled_posts;
CREATE TRIGGER update_scheduled_posts_updated_at BEFORE UPDATE ON public.scheduled_posts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_products_updated_at ON public.products;
CREATE TRIGGER update_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_orders_updated_at ON public.orders;
CREATE TRIGGER update_orders_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_cart_items_updated_at ON public.cart_items;
CREATE TRIGGER update_cart_items_updated_at BEFORE UPDATE ON public.cart_items FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_reports_updated_at ON public.reports;
CREATE TRIGGER update_reports_updated_at BEFORE UPDATE ON public.reports FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_report_notes_updated_at ON public.report_notes;
CREATE TRIGGER update_report_notes_updated_at BEFORE UPDATE ON public.report_notes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_wallets_updated ON public.wallets;
CREATE TRIGGER trg_wallets_updated BEFORE UPDATE ON public.wallets FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_tiers_updated ON public.subscription_tiers;
CREATE TRIGGER trg_tiers_updated BEFORE UPDATE ON public.subscription_tiers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_subs_updated ON public.subscriptions;
CREATE TRIGGER trg_subs_updated BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_verification_requests_updated ON public.verification_requests;
CREATE TRIGGER trg_verification_requests_updated BEFORE UPDATE ON public.verification_requests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_platform_plans_updated ON public.platform_plans;
CREATE TRIGGER trg_platform_plans_updated BEFORE UPDATE ON public.platform_plans FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_help_articles_updated ON public.help_articles;
CREATE TRIGGER trg_help_articles_updated BEFORE UPDATE ON public.help_articles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_support_tickets_updated ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_app_settings_updated_at ON public.app_settings;
CREATE TRIGGER update_app_settings_updated_at BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_profile_private_updated_at ON public.profile_private;
CREATE TRIGGER update_profile_private_updated_at BEFORE UPDATE ON public.profile_private FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Notification triggers
DROP TRIGGER IF EXISTS on_new_follow ON public.follows;
CREATE TRIGGER on_new_follow AFTER INSERT ON public.follows FOR EACH ROW EXECUTE FUNCTION public.notify_on_follow();

DROP TRIGGER IF EXISTS on_new_like ON public.likes;
CREATE TRIGGER on_new_like AFTER INSERT ON public.likes FOR EACH ROW EXECUTE FUNCTION public.notify_on_like();

DROP TRIGGER IF EXISTS on_new_comment ON public.comments;
CREATE TRIGGER on_new_comment AFTER INSERT ON public.comments FOR EACH ROW EXECUTE FUNCTION public.notify_on_comment();

DROP TRIGGER IF EXISTS on_follow_request_created ON public.follow_requests;
CREATE TRIGGER on_follow_request_created AFTER INSERT ON public.follow_requests FOR EACH ROW EXECUTE FUNCTION public.notify_on_follow_request();

-- Order enforcement triggers
DROP TRIGGER IF EXISTS enforce_order_insert_columns_trg ON public.orders;
CREATE TRIGGER enforce_order_insert_columns_trg BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.enforce_order_insert_columns();

DROP TRIGGER IF EXISTS enforce_order_update_columns_trg ON public.orders;
CREATE TRIGGER enforce_order_update_columns_trg BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.enforce_order_update_columns();

DROP TRIGGER IF EXISTS trg_enforce_order_item_price ON public.order_items;
CREATE TRIGGER trg_enforce_order_item_price BEFORE INSERT OR UPDATE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.enforce_order_item_price();

DROP TRIGGER IF EXISTS trg_recalc_order_total ON public.order_items;
CREATE TRIGGER trg_recalc_order_total AFTER INSERT OR UPDATE OR DELETE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.recalc_order_total();

DROP TRIGGER IF EXISTS trg_orders_fees ON public.orders;
CREATE TRIGGER trg_orders_fees AFTER INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.compute_order_fee();

DROP TRIGGER IF EXISTS trg_orders_payout ON public.orders;
CREATE TRIGGER trg_orders_payout AFTER UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.payout_on_order_complete();

-- Live chat ban trigger
DROP TRIGGER IF EXISTS trg_enforce_live_chat_ban ON public.live_chat_messages;
CREATE TRIGGER trg_enforce_live_chat_ban BEFORE INSERT ON public.live_chat_messages FOR EACH ROW EXECUTE FUNCTION public.enforce_live_chat_ban();

-- Demo guard triggers (block deletes in demo mode)
DO $$
DECLARE t TEXT;
DECLARE protected TEXT[] := ARRAY[
  'posts','reels','comments','post_images','product_images','products','profiles',
  'stories','highlights','promotions','subscription_tiers','live_streams',
  'live_chat_messages','live_products','scheduled_posts','messages','conversations',
  'conversation_participants','orders','order_items','reports','report_notes',
  'post_product_tags','wallets'
];
BEGIN
  FOREACH t IN ARRAY protected LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=t) THEN
      EXECUTE format('DROP TRIGGER IF EXISTS demo_guard_no_delete ON public.%I', t);
      EXECUTE format(
        'CREATE TRIGGER demo_guard_no_delete BEFORE DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.block_delete_in_demo_mode()', t);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- SEED DATA
-- ============================================================================

-- App settings
INSERT INTO public.app_settings (id, demo_mode) VALUES (true, true) ON CONFLICT (id) DO NOTHING;

-- Gifts catalog
INSERT INTO public.gifts_catalog (name, icon, price, value_to_creator) VALUES
  ('Heart','❤️',0.99,0.70),
  ('Star','⭐',1.99,1.40),
  ('Rocket','🚀',4.99,3.50),
  ('Crown','👑',9.99,7.00),
  ('Diamond','💎',24.99,17.50)
ON CONFLICT DO NOTHING;

-- Platform plans
INSERT INTO public.platform_plans (code, name, description, price, billing_period, badge_type, features, sort_order)
VALUES
  ('verified_monthly','Verified','Blue badge, proactive impersonation protection and priority support.',11.99,'monthly','verified',
   ARRAY['Verified blue badge','Impersonation protection','Priority support','Increased reach','Exclusive stickers'],1),
  ('verified_yearly','Verified Annual','Blue badge billed yearly — two months free.',119.90,'yearly','verified',
   ARRAY['Everything in Verified','2 months free','Annual account review'],2),
  ('business_verified','Verified for Business','Verification for brands with team access and enhanced support.',24.99,'monthly','business',
   ARRAY['Business verified badge','Team member access','Enhanced support','Business insights','Ad credits'],3)
ON CONFLICT (code) DO NOTHING;

-- Help articles
INSERT INTO public.help_articles (slug, category, title, body, sort_order) VALUES
  ('getting-started','account','Getting started on MXInsta','Create your account, add a profile photo and bio, then follow accounts you care about. Your feed fills up as you follow more people.',1),
  ('verified-badge','verification','How to get a verified badge','Go to Settings → Verified badge, submit your legal name, category and a government ID. Reviews usually take 1–3 days.',2),
  ('privacy-private-account','privacy','Make your account private','Settings → Privacy → Private account. Only approved followers will see your posts, stories and reels.',3),
  ('report-content','safety','Report a post, reel or account','Tap the three dots on any post or profile and choose Report. Our moderation team reviews every report.',4),
  ('monetization-basics','monetization','Earning money as a creator','Set up subscriptions, receive gifts during lives, and sell products from your shop. Payouts land in your wallet.',5),
  ('two-factor','security','Turn on two-factor authentication','Settings → Security → Two-factor authentication. Use an authenticator app for the strongest protection.',6),
  ('change-language','account','Change your language','Settings → Language to switch the interface language and region formatting.',7),
  ('repost-rules','content','Reposting other people''s content','You can repost public posts to your profile. The original creator is always credited and can remove the repost.',8)
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- SYNC: tables + columns that exist in app code / live DB but not in
-- db/schema.sql. Additive only — safe to re-run.
-- ============================================================================
SET search_path = public;

-- ----------------------------------------------------------------------------
-- close_friends
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.close_friends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  friend_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, friend_id)
);

-- ----------------------------------------------------------------------------
-- blocked_users
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.blocked_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, blocked_id)
);

-- ----------------------------------------------------------------------------
-- notes (24h profile notes)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  content VARCHAR(60) NOT NULL,
  audience TEXT NOT NULL DEFAULT 'followers' CHECK (audience IN ('followers', 'close_friends')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours')
);
CREATE INDEX IF NOT EXISTS idx_notes_expires ON public.notes(expires_at);

-- ----------------------------------------------------------------------------
-- message_requests (DM requests from non-followers)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.message_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(conversation_id)
);

-- ----------------------------------------------------------------------------
-- hashtags / post_hashtags / hashtag_follows
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hashtags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tag TEXT NOT NULL UNIQUE,
  posts_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hashtags_tag ON public.hashtags(tag);

CREATE TABLE IF NOT EXISTS public.post_hashtags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  hashtag_id UUID NOT NULL REFERENCES public.hashtags(id) ON DELETE CASCADE,
  UNIQUE(post_id, hashtag_id)
);

CREATE TABLE IF NOT EXISTS public.hashtag_follows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  hashtag_id UUID NOT NULL REFERENCES public.hashtags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, hashtag_id)
);

-- ----------------------------------------------------------------------------
-- audio_tracks / saved_audio
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audio_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT 'Unknown artist',
  audio_url TEXT NOT NULL,
  cover_image TEXT,
  duration_seconds INTEGER,
  usage_count INTEGER NOT NULL DEFAULT 0,
  is_trending BOOLEAN NOT NULL DEFAULT false,
  is_browsable BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.saved_audio (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  audio_id UUID NOT NULL REFERENCES public.audio_tracks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, audio_id)
);

-- ----------------------------------------------------------------------------
-- collections / collection_items (saved post/reel collections)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cover_image TEXT,
  is_private BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.collection_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id UUID NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(post_id, reel_id) = 1)
);

-- ----------------------------------------------------------------------------
-- comment_likes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.comment_likes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id UUID NOT NULL REFERENCES public.comments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(comment_id, user_id)
);

-- ----------------------------------------------------------------------------
-- fundraisers / fundraiser_donations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fundraisers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  goal_amount NUMERIC(14,2) NOT NULL CHECK (goal_amount > 0),
  raised_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (raised_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  deadline TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'cancelled')),
  cover_image TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.fundraiser_donations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fundraiser_id UUID NOT NULL REFERENCES public.fundraisers(id) ON DELETE CASCADE,
  donor_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- linked_accounts (account switching)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.linked_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  primary_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  linked_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(primary_user_id, linked_user_id),
  CHECK (primary_user_id <> linked_user_id)
);

-- ----------------------------------------------------------------------------
-- live_rooms / live_room_participants
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.live_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT,
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'ended')),
  guest_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.live_room_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'guest' CHECK (role IN ('host', 'guest', 'viewer')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at TIMESTAMPTZ,
  UNIQUE(room_id, user_id)
);

-- ----------------------------------------------------------------------------
-- live_tips
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.live_tips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  live_id UUID NOT NULL REFERENCES public.live_streams(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_live_tips_live ON public.live_tips(live_id);

-- ----------------------------------------------------------------------------
-- post_collaborators (collab posts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.post_collaborators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  collaborator_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  inviter_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(post_id, collaborator_id)
);

-- ----------------------------------------------------------------------------
-- push_subscriptions (web push)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  keys JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- story_add_yours (Add Yours prompts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.story_add_yours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  prompt_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- story_stickers (interactive stickers persisted per story)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.story_stickers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id UUID NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('poll', 'quiz', 'question', 'countdown', 'mention', 'link', 'slider', 'add_yours', 'location', 'music')),
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  position_x NUMERIC(5,4) NOT NULL DEFAULT 0.5,
  position_y NUMERIC(5,4) NOT NULL DEFAULT 0.5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_story_stickers_story ON public.story_stickers(story_id);

-- ----------------------------------------------------------------------------
-- avatars (user-created avatars)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.avatars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'My avatar',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- stories: archive + add-yours columns
-- ============================================================================
ALTER TABLE public.stories
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS add_yours_prompt_id UUID REFERENCES public.story_add_yours(id) ON DELETE SET NULL;

-- ============================================================================
-- messages: view-once media columns
-- ============================================================================
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS is_view_once BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS viewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS viewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

-- ============================================================================
-- profiles: restrict + translate helpers
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS restricted_accounts JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS translate_posts BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS translate_dms BOOLEAN NOT NULL DEFAULT true;

-- ============================================================================
-- GRANTS
-- ============================================================================
GRANT ALL ON ALL TABLES IN SCHEMA public TO mxinsta;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO mxinsta;
-- ============================================================================
-- BROADCAST CHANNELS
-- Creator-owned one-to-many channels: owner posts, members react/vote.
-- ============================================================================
SET search_path = public;

CREATE TABLE IF NOT EXISTS public.broadcast_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  description TEXT,
  avatar_url TEXT,
  invite_link_code TEXT UNIQUE,
  member_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bc_owner ON public.broadcast_channels(owner_id);

CREATE TABLE IF NOT EXISTS public.broadcast_channel_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.broadcast_channels(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(channel_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_bcm_user ON public.broadcast_channel_members(user_id);

CREATE TABLE IF NOT EXISTS public.broadcast_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id UUID NOT NULL REFERENCES public.broadcast_channels(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  text TEXT CHECK (char_length(text) <= 2000),
  message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'image', 'video', 'voice', 'poll', 'link')),
  media_url TEXT,
  poll JSONB,
  link_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bm_channel ON public.broadcast_messages(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.broadcast_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.broadcast_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS public.broadcast_poll_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.broadcast_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  option_index INTEGER NOT NULL CHECK (option_index >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(message_id, user_id)
);

-- ============================================================================
-- RESTRICT (soft-moderation: hidden comments, read w/o read receipt)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.restricted_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  restricted_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, restricted_id)
);

-- ============================================================================
-- PROFESSIONAL DASHBOARD / MEDIA KIT
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.media_kits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  headline TEXT,
  categories TEXT[] NOT NULL DEFAULT '{}',
  audience_gender_split JSONB NOT NULL DEFAULT '{"male":0,"female":0}'::jsonb,
  audience_top_locations TEXT[] NOT NULL DEFAULT '{}',
  audience_age_ranges JSONB NOT NULL DEFAULT '{}'::jsonb,
  avg_likes INTEGER NOT NULL DEFAULT 0,
  avg_comments INTEGER NOT NULL DEFAULT 0,
  avg_reach INTEGER NOT NULL DEFAULT 0,
  engagement_rate NUMERIC(6,4) NOT NULL DEFAULT 0,
  starting_rate NUMERIC(14,2),
  contact_email TEXT,
  is_public BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- BRANDED CONTENT / PAID PARTNERSHIP
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.branded_content_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
  reel_id UUID REFERENCES public.reels(id) ON DELETE CASCADE,
  brand_profile_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(post_id, reel_id) = 1)
);

-- ============================================================================
-- TRIAL REELS
-- ============================================================================
ALTER TABLE public.reels
  ADD COLUMN IF NOT EXISTS is_trial BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS trial_group_size INTEGER;

-- ============================================================================
-- FTS for translation helper (caption languages)
-- ============================================================================
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS language TEXT;

ALTER TABLE public.reels
  ADD COLUMN IF NOT EXISTS language TEXT;

-- ============================================================================
-- updated_at trigger for channels
-- ============================================================================
DROP TRIGGER IF EXISTS update_broadcast_channels_updated_at ON public.broadcast_channels;
CREATE TRIGGER update_broadcast_channels_updated_at BEFORE UPDATE ON public.broadcast_channels
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================


-- ============================================================================
-- SYNC: columns that exist in app code / live DB but were historically
-- missing from this file (DM rich features, group chats, reel remixes).
-- Additive and idempotent — safe against databases that already have them.
-- Mirrors db/migrations/20261219000000_sync_dms_groups_remix_columns.sql.
-- ============================================================================
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS message_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS media_url TEXT,
  ADD COLUMN IF NOT EXISTS reactions JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_edited BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_unsent BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shared_post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shared_reel_id UUID REFERENCES public.reels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shared_profile_id UUID REFERENCES public.profiles(user_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_messages_reply_to ON public.messages(reply_to_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON public.messages(conversation_id, created_at);

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_group BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS group_avatar TEXT,
  ADD COLUMN IF NOT EXISTS vanish_mode BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.conversation_participants
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.reels
  ADD COLUMN IF NOT EXISTS remix_parent_id UUID REFERENCES public.reels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS remix_type TEXT,
  ADD COLUMN IF NOT EXISTS is_remixable BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS audio_track_id UUID REFERENCES public.audio_tracks(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_reels_remix_parent ON public.reels(remix_parent_id);

-- ============================================================================
-- WAVE 2 FEATURE SYNC (mirrors db/migrations/20261220000000_*.sql)
-- alt text on posts + per-user conversation actions (mute/pin/archive,
-- soft per-user hide).
-- ============================================================================
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS alt_text TEXT;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS is_muted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.conversation_participants
  ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_conversations_participants_hidden
  ON public.conversation_participants(user_id, hidden_at);

-- Live like events drive floating hearts in the live viewer (item #8).
ALTER TABLE public.live_chat_messages
  ADD COLUMN IF NOT EXISTS message_type TEXT NOT NULL DEFAULT 'chat'
  CHECK (message_type IN ('chat', 'like'));

CREATE INDEX IF NOT EXISTS idx_live_chat_messages_type
  ON public.live_chat_messages(live_id, message_type);

-- ============================================================================
-- GRANTS
-- ============================================================================
GRANT ALL ON ALL TABLES IN SCHEMA public TO mxinsta;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO mxinsta;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO mxinsta;
