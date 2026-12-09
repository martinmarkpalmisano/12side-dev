BEGIN;
CREATE TABLE IF NOT EXISTS public.sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organizer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 spot_id bigint NOT NULL REFERENCES public.spots(id),
 sport_id bigint NOT NULL REFERENCES public.sports(id),
 starts_at timestamptz NOT NULL,
 description text NOT NULL DEFAULT '' CHECK (char_length(description)<=1000),
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT sessions_valid_spot_sport FOREIGN KEY(spot_id,sport_id) REFERENCES public.spot_sports(spot_id,sport_id)
);
CREATE TABLE IF NOT EXISTS public.session_participants (
 session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(session_id,user_id)
);
CREATE INDEX IF NOT EXISTS sessions_start_idx ON public.sessions(starts_at,id);
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_participants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sessions,public.session_participants FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.sessions,public.session_participants TO authenticated;
GRANT INSERT(organizer_id,spot_id,sport_id,starts_at,description) ON public.sessions TO authenticated;
GRANT DELETE ON public.sessions TO authenticated;
GRANT INSERT(session_id,user_id) ON public.session_participants TO authenticated;
GRANT DELETE ON public.session_participants TO authenticated;
DROP POLICY IF EXISTS sessions_read ON public.sessions;
CREATE POLICY sessions_read ON public.sessions FOR SELECT TO authenticated USING(true);
DROP POLICY IF EXISTS sessions_insert_own ON public.sessions;
CREATE POLICY sessions_insert_own ON public.sessions FOR INSERT TO authenticated WITH CHECK(organizer_id=(SELECT auth.uid()) AND starts_at>now());
DROP POLICY IF EXISTS sessions_delete_own ON public.sessions;
CREATE POLICY sessions_delete_own ON public.sessions FOR DELETE TO authenticated USING(organizer_id=(SELECT auth.uid()));
DROP POLICY IF EXISTS session_participants_read ON public.session_participants;
CREATE POLICY session_participants_read ON public.session_participants FOR SELECT TO authenticated USING(true);
DROP POLICY IF EXISTS session_participants_insert_own ON public.session_participants;
CREATE POLICY session_participants_insert_own ON public.session_participants FOR INSERT TO authenticated WITH CHECK(user_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.sessions s WHERE s.id=session_id AND s.starts_at>now() AND s.organizer_id<>(SELECT auth.uid())));
DROP POLICY IF EXISTS session_participants_delete_own ON public.session_participants;
CREATE POLICY session_participants_delete_own ON public.session_participants FOR DELETE TO authenticated USING(user_id=(SELECT auth.uid()));
COMMIT;
