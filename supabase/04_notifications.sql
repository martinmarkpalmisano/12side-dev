BEGIN;
CREATE TABLE IF NOT EXISTS public.notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
 comment_id uuid REFERENCES public.comments(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('like','comment')),
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz,
 CHECK (recipient_id <> actor_id),
 CHECK ((kind='comment' AND comment_id IS NOT NULL) OR (kind='like' AND comment_id IS NULL))
);
CREATE INDEX IF NOT EXISTS notifications_inbox_idx ON public.notifications(recipient_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS notifications_unread_idx ON public.notifications(recipient_id) WHERE read_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS notifications_like_unique ON public.notifications(post_id,actor_id) WHERE kind='like';
CREATE UNIQUE INDEX IF NOT EXISTS notifications_comment_unique ON public.notifications(comment_id) WHERE kind='comment';
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
DROP POLICY IF EXISTS notifications_read_own ON public.notifications;
CREATE POLICY notifications_read_own ON public.notifications FOR SELECT TO authenticated USING(recipient_id=(SELECT auth.uid()));
DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications FOR UPDATE TO authenticated USING(recipient_id=(SELECT auth.uid())) WITH CHECK(recipient_id=(SELECT auth.uid()));
CREATE OR REPLACE FUNCTION public.notify_post_interaction() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE recipient uuid;
BEGIN
 IF TG_OP='DELETE' THEN
  DELETE FROM public.notifications WHERE kind='like' AND post_id=OLD.post_id AND actor_id=OLD.user_id;
  RETURN OLD;
 END IF;
 SELECT user_id INTO recipient FROM public.posts WHERE id=NEW.post_id;
 IF recipient IS NULL OR recipient=NEW.user_id THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='likes' THEN
  INSERT INTO public.notifications(recipient_id,actor_id,post_id,kind) VALUES(recipient,NEW.user_id,NEW.post_id,'like') ON CONFLICT DO NOTHING;
 ELSIF TG_TABLE_NAME='comments' THEN
  INSERT INTO public.notifications(recipient_id,actor_id,post_id,comment_id,kind) VALUES(recipient,NEW.user_id,NEW.post_id,NEW.id,'comment') ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_post_interaction() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS notify_like_insert ON public.likes;
CREATE TRIGGER notify_like_insert AFTER INSERT ON public.likes FOR EACH ROW EXECUTE FUNCTION public.notify_post_interaction();
DROP TRIGGER IF EXISTS notify_like_delete ON public.likes;
CREATE TRIGGER notify_like_delete AFTER DELETE ON public.likes FOR EACH ROW EXECUTE FUNCTION public.notify_post_interaction();
DROP TRIGGER IF EXISTS notify_comment_insert ON public.comments;
CREATE TRIGGER notify_comment_insert AFTER INSERT ON public.comments FOR EACH ROW EXECUTE FUNCTION public.notify_post_interaction();
COMMIT;
