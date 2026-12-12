BEGIN;

-- NULL represents a worldwide post, not a physical spot.
-- The existing spot/sport foreign key still validates every non-NULL spot.
ALTER TABLE public.posts ALTER COLUMN spot_id DROP NOT NULL;

-- Existing authenticated INSERT grants and owner RLS policies remain in force.
NOTIFY pgrst, 'reload schema';
COMMIT;
