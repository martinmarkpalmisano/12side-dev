BEGIN;

-- Only the author's own comment text may be updated.
-- No permission to change the author, post, ID or creation time.
REVOKE UPDATE ON public.comments FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (id, post_id, user_id, content, created_at) ON public.comments FROM PUBLIC, anon, authenticated;
GRANT UPDATE (content) ON public.comments TO authenticated;

DROP POLICY IF EXISTS comments_update_own ON public.comments;
CREATE POLICY comments_update_own ON public.comments
 FOR UPDATE TO authenticated
 USING (user_id = (SELECT auth.uid()))
 WITH CHECK (user_id = (SELECT auth.uid()));

-- Existing comments_delete_own policy already restricts deletion to the author.
NOTIFY pgrst, 'reload schema';
COMMIT;
