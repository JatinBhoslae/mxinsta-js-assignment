-- Maintain live_rooms.listener_count / speaker_count / guest_count from
-- live_room_participants via trigger. Recompute-based (safe under deletes
-- and role changes). guest_count tracks role='host' (guests on stage).
-- Applied to production 2026-12-21.

BEGIN;

CREATE OR REPLACE FUNCTION live_room_participants_sync_counts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_room uuid;
BEGIN
  v_room := COALESCE(NEW.room_id, OLD.room_id);

  UPDATE live_rooms r
  SET
    listener_count = (
      SELECT count(*)::int FROM live_room_participants p
      WHERE p.room_id = v_room AND p.role = 'listener' AND p.left_at IS NULL
    ),
    speaker_count = (
      SELECT count(*)::int FROM live_room_participants p
      WHERE p.room_id = v_room AND p.role = 'speaker' AND p.left_at IS NULL
    ),
    guest_count = (
      SELECT count(*)::int FROM live_room_participants p
      WHERE p.room_id = v_room AND p.role = 'host' AND p.left_at IS NULL
    )
  WHERE r.id = v_room;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_live_room_participants_counts ON live_room_participants;
CREATE TRIGGER trg_live_room_participants_counts
  AFTER INSERT OR DELETE OR UPDATE OF role, left_at
  ON live_room_participants
  FOR EACH ROW
  EXECUTE FUNCTION live_room_participants_sync_counts();

-- Backfill: recompute counts for ALL rooms with participants
UPDATE live_rooms r
SET
  listener_count = COALESCE((SELECT count(*)::int FROM live_room_participants p WHERE p.room_id = r.id AND p.role = 'listener' AND p.left_at IS NULL), 0),
  speaker_count  = COALESCE((SELECT count(*)::int FROM live_room_participants p WHERE p.room_id = r.id AND p.role = 'speaker' AND p.left_at IS NULL), 0),
  guest_count    = COALESCE((SELECT count(*)::int FROM live_room_participants p WHERE p.room_id = r.id AND p.role = 'host' AND p.left_at IS NULL), 0);

COMMIT;