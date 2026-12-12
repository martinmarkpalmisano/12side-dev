BEGIN;

-- Participants can join until the session's local calendar day ends.
-- Future sessions remain joinable; organizers cannot join their own session.
DROP POLICY IF EXISTS session_participants_insert_own
ON public.session_participants;

CREATE POLICY session_participants_insert_own
ON public.session_participants
FOR INSERT TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.sessions s
    JOIN public.spots sp ON sp.id = s.spot_id
    WHERE s.id = session_participants.session_id
      AND s.organizer_id <> (SELECT auth.uid())
      AND (s.starts_at AT TIME ZONE sp.timezone)::date
          >= (now() AT TIME ZONE sp.timezone)::date
  )
);

NOTIFY pgrst, 'reload schema';
COMMIT;
