-- 20261221091000_live_start_notifications.sql
-- LIVE-START notifications for followers.
--
-- Pipeline: a live_streams row transitions to status='live' (INSERT with
-- status='live', or UPDATE to 'live' via the generic CRUD / presence paths)
-- -> this trigger fans a 'live' notification row out to the creator's
-- FOLLOWERS, respecting each follower's user_preferences.notif_live flag
-- (user_preferences has RLS; the function is SECURITY DEFINER so the fanout
-- reads preferences without an app identity, exactly like purchase_live_badge
-- in 20261221000000_live_rooms_schema_consolidation.sql) -> the server's
-- data.ts POST hook pushes to the creator and mobile renders type 'live'.
--
-- Idempotent: constraint drop/add guarded, CREATE OR REPLACE function,
-- DROP TRIGGER IF EXISTS + CREATE TRIGGER.

-- 1) Allow the new notification type.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check
  CHECK (type = ANY (ARRAY[
    'follow','like','comment','follow_request',
    'scheduled_published','scheduled_failed','mention','login_alert',
    'live_reminder','story_reaction','story_reply','live'
  ]));

-- 2) Fanout function: one row per follower (excluding the creator) who has
--    notif_live enabled. Default TRUE when no preferences row exists,
--    matching the notif_live column default in user_preferences.
CREATE OR REPLACE FUNCTION public.live_start_notify_followers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'live' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'live') THEN
    INSERT INTO public.notifications (user_id, actor_id, type)
    SELECT f.follower_id, NEW.creator_id, 'live'
    FROM public.follows f
    WHERE f.following_id = NEW.creator_id
      AND f.follower_id <> NEW.creator_id
      AND COALESCE(
        (SELECT p.notif_live FROM public.user_preferences p WHERE p.user_id = f.follower_id),
        TRUE
      );
  END IF;
  RETURN NEW;
END;
$$;

-- 3) Fire on INSERT with status='live' and on UPDATE transitioning to 'live'.
DROP TRIGGER IF EXISTS live_start_notify_followers_trg ON public.live_streams;
CREATE TRIGGER live_start_notify_followers_trg
  AFTER INSERT OR UPDATE OF status ON public.live_streams
  FOR EACH ROW
  EXECUTE FUNCTION public.live_start_notify_followers();