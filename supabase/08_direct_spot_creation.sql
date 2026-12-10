BEGIN;
-- Atomic creation: authenticated riders may create spots only through this validated RPC.
CREATE OR REPLACE FUNCTION public.create_rider_spot(
 p_name text,p_country text,p_region text,p_latitude double precision,
 p_longitude double precision,p_timezone text,p_description text,p_sport_ids bigint[],
 p_distinct boolean DEFAULT false
) RETURNS public.spots
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
 uid uuid := auth.uid();
 created public.spots%ROWTYPE;
 nearest double precision;
BEGIN
 IF uid IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=uid) THEN
  RAISE EXCEPTION 'Sign in first';
 END IF;
 IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 2 AND 100
 OR p_country IS NULL OR char_length(btrim(p_country)) NOT BETWEEN 2 AND 100
 OR p_region IS NULL OR char_length(btrim(p_region)) NOT BETWEEN 2 AND 100
 OR p_latitude IS NULL OR p_latitude NOT BETWEEN -90 AND 90
 OR p_longitude IS NULL OR p_longitude NOT BETWEEN -180 AND 180
 OR char_length(coalesce(p_description,''))>1000 THEN
  RAISE EXCEPTION 'Invalid spot details';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=p_timezone) THEN
  RAISE EXCEPTION 'Invalid timezone';
 END IF;
 IF coalesce(cardinality(p_sport_ids),0)=0 OR cardinality(p_sport_ids)>20
 OR EXISTS(SELECT 1 FROM unnest(p_sport_ids) AS x(id) WHERE x.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.sports s WHERE s.id=x.id)) THEN
  RAISE EXCEPTION 'Invalid sports';
 END IF;
 -- Serialize creation to prevent simultaneous duplicate inserts.
 PERFORM pg_catalog.pg_advisory_xact_lock(120067001::bigint);
 IF (SELECT count(*) FROM public.spots WHERE created_by=uid AND created_at>=now()-interval '24 hours')>=5 THEN
  RAISE EXCEPTION 'Daily spot creation limit reached (5 per 24 hours)';
 END IF;
 SELECT min(12742000*asin(sqrt(least(1.0,
  power(sin(radians(s.latitude-p_latitude)/2),2)+cos(radians(p_latitude))*cos(radians(s.latitude))*power(sin(radians(s.longitude-p_longitude)/2),2)
 )))) INTO nearest FROM public.spots s;
 IF nearest<=10 THEN RAISE EXCEPTION 'A spot already exists at this location. Use the existing spot.'; END IF;
 IF nearest<=500 AND NOT coalesce(p_distinct,false) THEN
  RAISE EXCEPTION 'Nearby spot found. Refresh the map and confirm this is a distinct spot.';
 END IF;
 INSERT INTO public.spots(name,country,region,latitude,longitude,timezone,description,created_by)
 VALUES(btrim(p_name),btrim(p_country),btrim(p_region),p_latitude,p_longitude,p_timezone,nullif(btrim(p_description),''),uid)
 RETURNING * INTO created;
 INSERT INTO public.spot_sports(spot_id,sport_id)
 SELECT DISTINCT created.id,x.id FROM unnest(p_sport_ids) AS x(id);
 RETURN created;
END;
$$;
REVOKE ALL ON FUNCTION public.create_rider_spot(text,text,text,double precision,double precision,text,text,bigint[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_rider_spot(text,text,text,double precision,double precision,text,text,bigint[],boolean) TO authenticated;
-- Keep historical submissions readable; disable new submissions through the obsolete workflow.
REVOKE INSERT ON public.spot_submissions FROM authenticated;
REVOKE INSERT (name,country,region,latitude,longitude,timezone,description,sport_ids) ON public.spot_submissions FROM authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
