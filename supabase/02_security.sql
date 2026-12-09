BEGIN;

-- Explicit grants: do not rely on Supabase's automatic table grants.
REVOKE ALL ON public.profiles, public.sports, public.spots,
 public.spot_sports, public.posts, public.comments, public.likes,
 public.spot_submissions FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON public.profiles, public.sports, public.spots,
 public.spot_sports, public.posts, public.comments, public.likes,
 public.spot_submissions TO authenticated;
GRANT UPDATE (display_name, username, bio, avatar_url)
 ON public.profiles TO authenticated;
GRANT INSERT (user_id, sport_id, spot_id, content, photo_url, wind_knots)
 ON public.posts TO authenticated;
GRANT DELETE ON public.posts TO authenticated;
GRANT INSERT (post_id, user_id, content) ON public.comments TO authenticated;
GRANT DELETE ON public.comments TO authenticated;
GRANT INSERT (post_id, user_id) ON public.likes TO authenticated;
GRANT DELETE ON public.likes TO authenticated;
GRANT INSERT (name, country, region, latitude, longitude, timezone,
 description, sport_ids) ON public.spot_submissions TO authenticated;

-- Public-schema RLS.
CREATE POLICY profiles_read ON public.profiles
 FOR SELECT TO authenticated USING (true);
CREATE POLICY profiles_update_own ON public.profiles
 FOR UPDATE TO authenticated USING (id = (SELECT auth.uid()))
 WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY sports_read ON public.sports
 FOR SELECT TO authenticated USING (true);
CREATE POLICY spots_read ON public.spots
 FOR SELECT TO authenticated USING (true);
CREATE POLICY spot_sports_read ON public.spot_sports
 FOR SELECT TO authenticated USING (true);

CREATE POLICY posts_read ON public.posts
 FOR SELECT TO authenticated USING (true);
CREATE POLICY posts_insert_own ON public.posts
 FOR INSERT TO authenticated WITH CHECK (
 user_id = (SELECT auth.uid()) AND
 (photo_url IS NULL OR split_part(photo_url, '/', 1) = (SELECT auth.uid())::text)
 );
CREATE POLICY posts_delete_own ON public.posts
 FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY comments_read ON public.comments
 FOR SELECT TO authenticated USING (true);
CREATE POLICY comments_insert_own ON public.comments
 FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY comments_delete_own ON public.comments
 FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY likes_read ON public.likes
 FOR SELECT TO authenticated USING (true);
CREATE POLICY likes_insert_own ON public.likes
 FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY likes_delete_own ON public.likes
 FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY submissions_read_own ON public.spot_submissions
 FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY submissions_insert_own ON public.spot_submissions
 FOR INSERT TO authenticated WITH CHECK (
 user_id = (SELECT auth.uid()) AND status = 'pending'
 AND reviewed_at IS NULL AND approved_spot_id IS NULL
 );

-- Only administrative roles may approve submissions.
REVOKE ALL ON FUNCTION public.approve_spot_submission(uuid)
 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user()
 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_spot_submission()
 FROM PUBLIC, anon, authenticated;

-- Private photo bucket (5 MiB maximum per image).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('post-images', 'post-images', false, 5242880,
 ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET
 public = false,
 file_size_limit = EXCLUDED.file_size_limit,
 allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY post_images_read ON storage.objects
 FOR SELECT TO authenticated USING (bucket_id = 'post-images');
CREATE POLICY post_images_insert_own ON storage.objects
 FOR INSERT TO authenticated WITH CHECK (
 bucket_id = 'post-images'
 AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
 );
CREATE POLICY post_images_delete_own ON storage.objects
 FOR DELETE TO authenticated USING (
 bucket_id = 'post-images'
 AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
 );

COMMIT;
