-- DEV first. Adds authenticated self-service hard deletion; does not delete any accounts on migration.
BEGIN;

-- A deleted rider's still-unexpired access JWT must not grant community access.
CREATE OR REPLACE FUNCTION public.rider_account_exists()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
 SELECT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = (SELECT auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.rider_account_exists() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rider_account_exists() TO authenticated;

-- Keep existing permissive rules; require a still-existing Auth user as an additional condition.
DO $$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['profiles','sports','spots','spot_sports','posts','comments','likes','spot_submissions','notifications','sessions','session_participants','rider_preferences']
 LOOP
  EXECUTE pg_catalog.format('DROP POLICY IF EXISTS active_rider_account ON public.%I', tbl);
  EXECUTE pg_catalog.format('CREATE POLICY active_rider_account ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.rider_account_exists())) WITH CHECK ((SELECT public.rider_account_exists()))', tbl);
 END LOOP;
END;
$$;
DROP POLICY IF EXISTS active_rider_post_images ON storage.objects;
CREATE POLICY active_rider_post_images ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
 USING (bucket_id <> 'post-images' OR (SELECT public.rider_account_exists()))
 WITH CHECK (bucket_id <> 'post-images' OR (SELECT public.rider_account_exists()));

-- Validate a real, still-present auth session; never accept a target user ID.
CREATE OR REPLACE FUNCTION public.account_deletion_uid(p_confirmation text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE uid uuid := auth.uid();
BEGIN
 IF p_confirmation IS DISTINCT FROM 'DELETE' THEN
  RAISE EXCEPTION 'Type DELETE to confirm account deletion';
 END IF;
 IF uid IS NULL OR NOT EXISTS (
  SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id = s.user_id
  WHERE s.user_id = uid AND s.id::text = auth.jwt()->>'session_id'
 ) THEN
  RAISE EXCEPTION 'Please sign in again to delete your account';
 END IF;
 RETURN uid;
END;
$$;
REVOKE ALL ON FUNCTION public.account_deletion_uid(text) FROM PUBLIC, anon, authenticated;

-- Return only the caller's post-image object paths (including orphaned uploads).
-- Refuse unexpected ownership/location rather than deleting another user's files.
CREATE OR REPLACE FUNCTION public.account_deletion_files(p_confirmation text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE uid uuid := public.account_deletion_uid(p_confirmation);
BEGIN
 IF EXISTS (
  SELECT 1 FROM storage.objects o
  WHERE (o.owner_id = uid::text OR o.owner = uid)
  AND (o.bucket_id <> 'post-images' OR split_part(o.name,'/',1) <> uid::text)
 ) THEN
  RAISE EXCEPTION 'Unexpected storage ownership; contact support before deleting your account';
 END IF;
 IF EXISTS (
  SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'post-images'
   AND split_part(o.name,'/',1) = uid::text
   AND ((o.owner_id IS NOT NULL AND o.owner_id <> uid::text) OR (o.owner IS NOT NULL AND o.owner <> uid))
 ) THEN
  RAISE EXCEPTION 'Unexpected storage ownership; contact support before deleting your account';
 END IF;
 RETURN coalesce((
  SELECT pg_catalog.jsonb_agg(o.name ORDER BY o.name)
  FROM storage.objects o WHERE o.bucket_id = 'post-images'
  AND split_part(o.name,'/',1) = uid::text
 ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.account_deletion_files(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_deletion_files(text) TO authenticated;

-- Only after actual files have been removed through the Storage API.
CREATE OR REPLACE FUNCTION public.delete_my_account(p_confirmation text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE uid uuid := public.account_deletion_uid(p_confirmation);
BEGIN
 PERFORM 1 FROM auth.users WHERE id = uid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account is no longer available'; END IF;
 IF EXISTS (
  SELECT 1 FROM storage.objects o WHERE o.owner_id = uid::text OR o.owner = uid
  OR (o.bucket_id = 'post-images' AND split_part(o.name,'/',1) = uid::text)
 ) THEN
  RAISE EXCEPTION 'Photos still remain; retry account deletion';
 END IF;
 -- Existing FKs cascade profile/posts/comments/likes/sessions/participants/preferences etc.
 -- Shared spot records retain their catalogue information with created_by set to NULL.
 DELETE FROM auth.users WHERE id = uid;
 RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_my_account(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_my_account(text) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
