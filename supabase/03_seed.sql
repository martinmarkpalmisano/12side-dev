BEGIN;

INSERT INTO public.sports (id, name) VALUES
 (1, 'Kitesurfing'),
 (2, 'Surfing'),
 (3, 'Wing');

-- Test catalogue: approximate coordinates from the existing 12side catalogue.
-- Not a live export of production data or verification of local access.
INSERT INTO public.spots (id, name, country, region, latitude, longitude, timezone) VALUES
 (1, 'Playa de Vargas', 'Spain', 'Gran Canaria', 27.857, -15.407, 'Atlantic/Canary'),
 (2, 'Pozo Izquierdo', 'Spain', 'Gran Canaria', 27.824, -15.421, 'Atlantic/Canary'),
 (3, 'Playa del Inglés', 'Spain', 'Gran Canaria', 27.758, -15.569, 'Atlantic/Canary'),
 (4, 'Las Canteras', 'Spain', 'Gran Canaria', 28.14, -15.437, 'Atlantic/Canary'),
 (5, 'Lendinuso', 'Italy', 'Puglia', 40.51663, 18.09287, 'Europe/Rome'),
 (6, 'Lizzano', 'Italy', 'Puglia', 40.36, 17.443, 'Europe/Rome'),
 (7, 'Lido Tavernese', 'Italy', 'Puglia', 40.8197, 17.49788, 'Europe/Rome'),
 (8, 'Apani', 'Italy', 'Puglia', 40.69408, 17.83144, 'Europe/Rome'),
 (9, 'Il Capitolo', 'Italy', 'Puglia', 40.9066, 17.34786, 'Europe/Rome'),
 (10, 'Porto Cesareo', 'Italy', 'Puglia', 40.27, 17.886, 'Europe/Rome'),
 (11, 'Torre Canne', 'Italy', 'Puglia', 40.84167, 17.46944, 'Europe/Rome'),
 (12, 'El faro', 'Spain', 'Gran Canaria', 27.7348323, -15.59841156, 'Atlantic/Canary');

-- Provisional compatibility: all three sports at spots 1-10;
-- Torre Canne is Wing only and El faro is Surfing only.
INSERT INTO public.spot_sports (spot_id, sport_id)
SELECT sp.id, s.id
FROM public.spots sp
CROSS JOIN public.sports s
WHERE sp.id BETWEEN 1 AND 10
   OR (sp.id = 11 AND s.id = 3)
   OR (sp.id = 12 AND s.id = 2);

-- Advance identity sequences after explicit seed IDs.
SELECT setval(pg_get_serial_sequence('public.sports','id'), (SELECT max(id) FROM public.sports), true);
SELECT setval(pg_get_serial_sequence('public.spots','id'), (SELECT max(id) FROM public.spots), true);

COMMIT;

SELECT
 (SELECT count(*) FROM public.sports) AS sports,
 (SELECT count(*) FROM public.spots) AS spots,
 (SELECT count(*) FROM public.spot_sports) AS sport_associations,
 (SELECT count(*) FROM public.profiles) AS profiles,
 (SELECT count(*) FROM public.posts) AS posts;
