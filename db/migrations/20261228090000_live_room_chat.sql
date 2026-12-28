BEGIN;
CREATE TABLE IF NOT EXISTS public.live_room_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  text text NOT NULL CHECK (char_length(btrim(text)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_room_chat_room_created_idx ON public.live_room_chat_messages(room_id, created_at DESC);
GRANT SELECT, INSERT ON public.live_room_chat_messages TO mxinsta;
COMMIT;
