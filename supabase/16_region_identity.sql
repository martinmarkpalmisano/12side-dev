BEGIN;
-- Additive, backwards-compatible region identity. Source coordinates and spot IDs are unchanged.
-- Keep these canonical labels in sync with community.js (including the aliases from migration 07).
CREATE OR REPLACE FUNCTION public.geo_label(p_value text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=''
AS $$ SELECT pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_value,''),'[[:space:]]+',' ','g')) $$;

CREATE OR REPLACE FUNCTION public.geo_country_name(p_country text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=''
AS $$
 SELECT CASE pg_catalog.lower(public.geo_label(p_country))
  WHEN 'italy' THEN 'Italy' WHEN 'italia' THEN 'Italy'
  WHEN 'spain' THEN 'Spain' WHEN 'españa' THEN 'Spain'
  ELSE coalesce(nullif(public.geo_label(p_country),''),'Other')
 END
$$;

CREATE OR REPLACE FUNCTION public.geo_region_name(p_country text,p_region text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=''
AS $$
 SELECT CASE
  WHEN pg_catalog.lower(public.geo_country_name(p_country))='italy'
       AND pg_catalog.lower(public.geo_label(p_region)) IN ('puglia','apulia') THEN 'Apulia'
  WHEN pg_catalog.lower(public.geo_country_name(p_country))='spain'
       AND pg_catalog.lower(public.geo_label(p_region)) IN ('gran canaria','canary islands') THEN 'Canary Islands'
  ELSE public.geo_label(p_region)
 END
$$;

CREATE OR REPLACE FUNCTION public.geo_key_part(p_value text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=''
AS $$ SELECT pg_catalog.replace(pg_catalog.replace(pg_catalog.lower(public.geo_label(p_value)),'%','%25'),':','%3a') $$;

CREATE OR REPLACE FUNCTION public.spot_region_key(p_country text,p_region text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=''
AS $$
 SELECT CASE WHEN public.geo_region_name(p_country,p_region)='' THEN NULL
 ELSE 'geo:'||public.geo_key_part(public.geo_country_name(p_country))||':'||public.geo_key_part(public.geo_region_name(p_country,p_region)) END
$$;

-- Existing spots are automatically backfilled and all new/edited spots derive their identity.
-- No rewriting of names, coordinates, post/session foreign keys, or rider-owned records.
ALTER TABLE public.spots ADD COLUMN IF NOT EXISTS region_key text
 GENERATED ALWAYS AS (public.spot_region_key(country,region)) STORED;
CREATE INDEX IF NOT EXISTS spots_region_key_idx ON public.spots(region_key);
GRANT SELECT(region_key) ON public.spots TO authenticated;

ALTER TABLE public.rider_preferences ADD COLUMN IF NOT EXISTS default_region_key text;

-- A legacy preference has only a region name. Migrate it only when its country is unambiguous.
CREATE OR REPLACE FUNCTION public.resolve_legacy_region_key(p_region text) RETURNS text
LANGUAGE sql STABLE SET search_path=''
AS $$
 SELECT CASE WHEN p_region='Worldwide' THEN 'Worldwide' ELSE (
  SELECT CASE WHEN count(DISTINCT s.region_key)=1 THEN min(s.region_key) ELSE NULL END
  FROM public.spots s
  WHERE s.region_key IS NOT NULL
    AND pg_catalog.lower(public.geo_region_name(s.country,s.region))=
        pg_catalog.lower(public.geo_region_name(s.country,p_region))
 ) END
$$;

UPDATE public.rider_preferences
SET default_region_key=public.resolve_legacy_region_key(default_region)
WHERE default_region_key IS NULL;

-- Keep older clients working: a legacy-only preference write gets a uniquely resolved key,
-- or NULL if the bare name is ambiguous. A valid explicitly supplied key is preserved.
CREATE OR REPLACE FUNCTION public.sync_legacy_region_preference() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.default_region IS DISTINCT FROM OLD.default_region
      AND NEW.default_region_key IS NOT DISTINCT FROM OLD.default_region_key
      AND NOT ((NEW.default_region='Worldwide' AND NEW.default_region_key='Worldwide')
       OR EXISTS(SELECT 1 FROM public.spots s WHERE s.region=NEW.default_region AND s.region_key=NEW.default_region_key)) THEN
   NEW.default_region_key := public.resolve_legacy_region_key(NEW.default_region);
  END IF;
 END IF;
 IF NEW.default_region_key IS NULL THEN
  NEW.default_region_key := public.resolve_legacy_region_key(NEW.default_region);
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS rider_preferences_sync_region_key ON public.rider_preferences;
CREATE TRIGGER rider_preferences_sync_region_key
 BEFORE INSERT OR UPDATE OF default_region,default_region_key ON public.rider_preferences
 FOR EACH ROW EXECUTE FUNCTION public.sync_legacy_region_preference();

-- Keep the existing private, owner-scoped policies; validate both the old name and the new key.
GRANT INSERT(default_region_key), UPDATE(default_region_key) ON public.rider_preferences TO authenticated;
DROP POLICY IF EXISTS rider_preferences_insert ON public.rider_preferences;
CREATE POLICY rider_preferences_insert ON public.rider_preferences FOR INSERT TO authenticated
WITH CHECK (user_id=(SELECT auth.uid()) AND (
 (default_region='Worldwide' AND (default_region_key IS NULL OR default_region_key='Worldwide'))
 OR EXISTS (SELECT 1 FROM public.spots s WHERE s.region=default_region
  AND (default_region_key IS NULL OR s.region_key=default_region_key))
));
DROP POLICY IF EXISTS rider_preferences_update ON public.rider_preferences;
CREATE POLICY rider_preferences_update ON public.rider_preferences FOR UPDATE TO authenticated
USING (user_id=(SELECT auth.uid()))
WITH CHECK (user_id=(SELECT auth.uid()) AND (
 (default_region='Worldwide' AND (default_region_key IS NULL OR default_region_key='Worldwide'))
 OR EXISTS (SELECT 1 FROM public.spots s WHERE s.region=default_region
  AND (default_region_key IS NULL OR s.region_key=default_region_key))
));

-- Exactly the authenticated rider's own preference is updated. Keep a raw existing
-- region label for older application versions; the new column carries the full identity.
CREATE OR REPLACE FUNCTION public.set_default_region_key(p_region_key text) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE legacy_name text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 IF p_region_key='Worldwide' THEN legacy_name:='Worldwide';
 ELSE SELECT min(s.region) INTO legacy_name FROM public.spots s WHERE s.region_key=p_region_key;
 END IF;
 IF legacy_name IS NULL THEN RAISE EXCEPTION 'Choose an available region'; END IF;
 INSERT INTO public.rider_preferences(user_id,default_region,default_region_key)
 VALUES(auth.uid(),legacy_name,p_region_key)
 ON CONFLICT(user_id) DO UPDATE SET default_region=EXCLUDED.default_region,
  default_region_key=EXCLUDED.default_region_key;
 RETURN p_region_key;
END;
$$;

-- Old callers intentionally cannot choose a country. Do not retain a stale qualified key.
CREATE OR REPLACE FUNCTION public.set_default_region(p_region text) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
 INSERT INTO public.rider_preferences(user_id,default_region,default_region_key)
 VALUES(auth.uid(),p_region,public.resolve_legacy_region_key(p_region))
 ON CONFLICT(user_id) DO UPDATE SET default_region=EXCLUDED.default_region,
  default_region_key=EXCLUDED.default_region_key;
 RETURN p_region;
END;
$$;
REVOKE ALL ON FUNCTION public.set_default_region_key(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_default_region_key(text) TO authenticated;
REVOKE ALL ON FUNCTION public.set_default_region(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_default_region(text) TO authenticated;
-- Helper functions use public spot metadata only, never rider preferences.
NOTIFY pgrst,'reload schema';
COMMIT;
