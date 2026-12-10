BEGIN;
-- Account-scoped private settings, independent from public rider profiles.
CREATE TABLE IF NOT EXISTS public.rider_preferences (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 default_region text NOT NULL DEFAULT 'Worldwide' CHECK (char_length(btrim(default_region)) BETWEEN 1 AND 100)
);
ALTER TABLE public.rider_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rider_preferences FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.rider_preferences TO authenticated;
GRANT INSERT(user_id,default_region) ON public.rider_preferences TO authenticated;
GRANT UPDATE(default_region) ON public.rider_preferences TO authenticated;
DROP POLICY IF EXISTS rider_preferences_read ON public.rider_preferences;
CREATE POLICY rider_preferences_read ON public.rider_preferences FOR SELECT TO authenticated USING(user_id=(SELECT auth.uid()));
DROP POLICY IF EXISTS rider_preferences_insert ON public.rider_preferences;
CREATE POLICY rider_preferences_insert ON public.rider_preferences FOR INSERT TO authenticated WITH CHECK(user_id=(SELECT auth.uid()) AND (default_region='Worldwide' OR EXISTS(SELECT 1 FROM public.spots s WHERE s.region=default_region)));
DROP POLICY IF EXISTS rider_preferences_update ON public.rider_preferences;
CREATE POLICY rider_preferences_update ON public.rider_preferences FOR UPDATE TO authenticated USING(user_id=(SELECT auth.uid())) WITH CHECK(user_id=(SELECT auth.uid()) AND (default_region='Worldwide' OR EXISTS(SELECT 1 FROM public.spots s WHERE s.region=default_region)));
-- Atomic upsert, without granting UPDATE on the ownership column.
CREATE OR REPLACE FUNCTION public.set_default_region(p_region text) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 INSERT INTO public.rider_preferences(user_id,default_region) VALUES(auth.uid(),p_region)
 ON CONFLICT(user_id) DO UPDATE SET default_region=EXCLUDED.default_region;
 RETURN p_region;
END;
$$;
REVOKE ALL ON FUNCTION public.set_default_region(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_default_region(text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
