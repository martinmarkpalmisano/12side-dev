BEGIN;

-- Initialize readable names for new Google riders.
-- Preserve the existing email/password registration behavior.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
 v_name text;
 v_base text;
 v_username text;
 v_try integer := 0;
BEGIN
 v_name := COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'display_name'), ''),
   CASE WHEN NEW.raw_app_meta_data->>'provider' = 'google' THEN
     COALESCE(NULLIF(btrim(NEW.raw_user_meta_data->>'full_name'), ''),
              NULLIF(btrim(NEW.raw_user_meta_data->>'name'), ''))
   END, 'Rider');
 v_name := left(v_name,80);
 IF NEW.raw_app_meta_data->>'provider' = 'google' THEN
   v_base := trim(both '_' from regexp_replace(lower(v_name),'[^a-z0-9]+','_','g'));
   v_base := COALESCE(NULLIF(left(v_base,50),''),'rider');
   LOOP
     v_username := CASE WHEN v_try=0 THEN v_base
       WHEN v_try=1 THEN v_base||'_'||left(replace(NEW.id::text,'-',''),8)
       ELSE v_base||'_'||left(replace(NEW.id::text,'-',''),8)||'_'||v_try::text END;
     INSERT INTO public.profiles(id,username,display_name)
     VALUES(NEW.id,v_username,v_name)
     ON CONFLICT(username) DO NOTHING;
     EXIT WHEN FOUND;
     v_try := v_try+1;
   END LOOP;
 ELSE
   INSERT INTO public.profiles(id,username,display_name)
   VALUES(NEW.id,'rider_'||replace(NEW.id::text,'-',''),v_name);
 END IF;
 RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Repair the single untouched Google test profile, without changing others.
DO $$
DECLARE
 r record;
 v_name text;
 v_base text;
 v_username text;
 v_try integer := 0;
BEGIN
 SELECT p.id,u.raw_user_meta_data INTO r
 FROM public.profiles p JOIN auth.users u ON u.id=p.id
 WHERE p.id='c9241878-e367-494c-8c45-68c7fd3e0332'::uuid
   AND p.display_name='Rider'
   AND p.username='rider_'||replace(p.id::text,'-','')
   AND u.raw_app_meta_data->>'provider'='google'
 FOR UPDATE OF p;
 IF NOT FOUND THEN RETURN; END IF;
 v_name := left(COALESCE(NULLIF(btrim(r.raw_user_meta_data->>'full_name'),''),
                         NULLIF(btrim(r.raw_user_meta_data->>'name'),'')),80);
 IF v_name IS NULL THEN RETURN; END IF;
 v_base := COALESCE(NULLIF(left(trim(both '_' from regexp_replace(lower(v_name),'[^a-z0-9]+','_','g')),50),''),'rider');
 LOOP
   v_username := CASE WHEN v_try=0 THEN v_base
     WHEN v_try=1 THEN v_base||'_'||left(replace(r.id::text,'-',''),8)
     ELSE v_base||'_'||left(replace(r.id::text,'-',''),8)||'_'||v_try::text END;
   BEGIN
     UPDATE public.profiles SET display_name=v_name,username=v_username WHERE id=r.id;
     EXIT;
   EXCEPTION WHEN unique_violation THEN v_try:=v_try+1;
   END;
 END LOOP;
END;
$$;

COMMIT;
