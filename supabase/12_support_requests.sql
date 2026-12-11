-- In-app Feedback & Support inbox. Run in DEV first.
BEGIN;

CREATE TABLE IF NOT EXISTS public.support_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 request_type text NOT NULL CHECK (request_type IN ('feedback','support')),
 message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 3 AND 2000),
 status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewed','resolved')),
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_requests_user_created_idx
 ON public.support_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_requests_status_created_idx
 ON public.support_requests(status, created_at DESC);

ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.support_requests TO service_role;

-- The signed-in rider can submit a request, but not read or modify the inbox.
-- The rider ID and timestamp are assigned by the server, not the client.
CREATE OR REPLACE FUNCTION public.submit_support_request(
 p_request_id uuid, p_request_type text, p_message text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
 uid uuid := auth.uid();
 body text := btrim(p_message);
 existing public.support_requests%ROWTYPE;
BEGIN
 IF uid IS NULL OR NOT EXISTS (
  SELECT 1 FROM auth.sessions s JOIN public.profiles p ON p.id=s.user_id
  WHERE s.user_id=uid AND s.id::text=auth.jwt()->>'session_id'
 ) THEN
  RAISE EXCEPTION 'Sign in again to submit a request';
 END IF;
 IF p_request_id IS NULL OR p_request_type IS NULL OR p_request_type NOT IN ('feedback','support')
 OR body IS NULL OR char_length(body) NOT BETWEEN 3 AND 2000 THEN
  RAISE EXCEPTION 'Choose a request type and enter 3 to 2000 characters';
 END IF;
 -- Serialize submissions by rider to enforce the rate limit and prevent duplicate retries.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('support:'||uid::text, 0));
 SELECT * INTO existing FROM public.support_requests WHERE id=p_request_id;
 IF FOUND THEN
  IF existing.user_id=uid AND existing.request_type=p_request_type AND existing.message=body THEN
   RETURN existing.id;
  END IF;
  RAISE EXCEPTION 'Request could not be accepted; open a new form';
 END IF;
 IF (SELECT count(*) FROM public.support_requests WHERE user_id=uid AND created_at>=now()-interval '1 hour')>=5
 OR (SELECT count(*) FROM public.support_requests WHERE user_id=uid AND created_at>=now()-interval '24 hours')>=20 THEN
  RAISE EXCEPTION 'You have reached the submission limit. Please try again later.';
 END IF;
 INSERT INTO public.support_requests(id,user_id,request_type,message)
 VALUES(p_request_id,uid,p_request_type,body);
 RETURN p_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_support_request(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_support_request(uuid,text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
