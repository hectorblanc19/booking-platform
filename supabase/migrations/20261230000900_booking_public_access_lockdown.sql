BEGIN;

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public insert"
ON public.appointments;

DROP POLICY IF EXISTS allow_insert
ON public.appointments;

DROP POLICY IF EXISTS allow_update
ON public.appointments;

REVOKE INSERT, UPDATE, DELETE
ON public.appointments
FROM PUBLIC, anon, authenticated;

REVOKE SELECT
ON public.appointments
FROM PUBLIC, anon;

DO $$
DECLARE
    columns text;
BEGIN
    SELECT string_agg(format('%I', attname), ', ')
    INTO columns
    FROM pg_attribute
    WHERE attrelid = 'public.appointments'::regclass
    AND attnum > 0
    AND NOT attisdropped;

    EXECUTE format(
        'REVOKE INSERT (%s), UPDATE (%s) ON public.appointments FROM PUBLIC, anon, authenticated',
        columns, columns
    );

    EXECUTE format(
        'REVOKE SELECT (%s) ON public.appointments FROM PUBLIC, anon',
        columns
    );

    IF NOT has_table_privilege(
        'service_role', 'public.appointments', 'INSERT'
    ) OR NOT has_table_privilege(
        'service_role', 'public.appointments', 'UPDATE'
    ) THEN
        RAISE EXCEPTION 'Protected server permissions unavailable';
    END IF;

    RAISE NOTICE 'PASS | Protected server write access preserved';

    IF NOT has_table_privilege(
        'authenticated', 'public.appointments', 'SELECT'
    ) THEN
        RAISE EXCEPTION 'Authenticated read access missing';
    END IF;

    RAISE NOTICE 'PASS | Authorized dashboard read access preserved';
END $$;

COMMIT;
