BEGIN;
ALTER TABLE public.notifications ALTER COLUMN post_id DROP NOT NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS session_id uuid REFERENCES public.sessions(id) ON DELETE CASCADE;
-- Replace only the original kind-related checks; retain the recipient/actor check.
DO $$
DECLARE c record;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='public.notifications'::regclass AND contype='c' AND pg_get_constraintdef(oid) ~ '\mkind\M'
 LOOP
  EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I',c.conname);
 END LOOP;
END $$;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_kind_valid CHECK(kind IN ('like','comment','session_join'));
ALTER TABLE public.notifications ADD CONSTRAINT notifications_target_valid CHECK(
 (kind='like' AND post_id IS NOT NULL AND comment_id IS NULL AND session_id IS NULL)
 OR (kind='comment' AND post_id IS NOT NULL AND comment_id IS NOT NULL AND session_id IS NULL)
 OR (kind='session_join' AND session_id IS NOT NULL AND post_id IS NULL AND comment_id IS NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_session_join_unique ON public.notifications(session_id,actor_id) WHERE kind='session_join';
CREATE OR REPLACE FUNCTION public.notify_session_participation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE recipient uuid;
BEGIN
 IF TG_OP='DELETE' THEN
  DELETE FROM public.notifications WHERE kind='session_join' AND session_id=OLD.session_id AND actor_id=OLD.user_id;
  RETURN OLD;
 END IF;
 SELECT organizer_id INTO recipient FROM public.sessions WHERE id=NEW.session_id;
 IF recipient IS NOT NULL AND recipient<>NEW.user_id THEN
  INSERT INTO public.notifications(recipient_id,actor_id,session_id,kind)
   VALUES(recipient,NEW.user_id,NEW.session_id,'session_join') ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_session_participation() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS notify_session_join ON public.session_participants;
CREATE TRIGGER notify_session_join AFTER INSERT ON public.session_participants FOR EACH ROW EXECUTE FUNCTION public.notify_session_participation();
DROP TRIGGER IF EXISTS notify_session_leave ON public.session_participants;
CREATE TRIGGER notify_session_leave AFTER DELETE ON public.session_participants FOR EACH ROW EXECUTE FUNCTION public.notify_session_participation();
NOTIFY pgrst,'reload schema';
COMMIT;
