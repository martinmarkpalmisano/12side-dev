-- 12side DEV v216. Additive, compatible with existing clients and photo posts.
-- One client-generated UUID per intentional text post or comment. A repeated
-- request from that rider can only create one live row in the target table.
BEGIN;
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS client_request_id uuid;
ALTER TABLE public.comments ADD COLUMN IF NOT EXISTS client_request_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS posts_rider_request_uidx
  ON public.posts(user_id, client_request_id) WHERE client_request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS comments_rider_request_uidx
  ON public.comments(user_id, client_request_id) WHERE client_request_id IS NOT NULL;

-- Keep the existing authorship policies and restrict the new grant to INSERT.
GRANT INSERT (client_request_id) ON public.posts, public.comments TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
