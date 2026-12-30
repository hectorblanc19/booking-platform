BEGIN;

CREATE INDEX appointments_business_id_cursor_idx
ON public.appointments (business_id, id);

CREATE INDEX appointments_business_date_cursor_idx
ON public.appointments (business_id, date, id);

CREATE FUNCTION public.booking_customer_key(
    p_phone text,
    p_email text,
    p_id uuid
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
    SELECT CASE
        WHEN regexp_replace(
            COALESCE(p_phone, ''), '[^0-9]', '', 'g'
        ) <> ''
        THEN 'phone:' || regexp_replace(
            COALESCE(p_phone, ''), '[^0-9]', '', 'g'
        )

        WHEN btrim(COALESCE(p_email, '')) <> ''
        THEN 'email:' || lower(btrim(p_email))

        ELSE 'appointment:' || p_id::text
    END;
$$;

CREATE INDEX appointments_business_customer_history_idx
ON public.appointments (
    business_id,
    public.booking_customer_key(
        customer_phone,
        customer_email,
        id
    ),
    date DESC NULLS LAST,
    "time" DESC NULLS LAST,
    id
);

CREATE FUNCTION public.booking_customer_directory(
    p_business uuid,
    p_search text,
    p_page integer
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
    WITH keyed AS (
        SELECT
            id,
            date,
            "time",
            customer_name,
            customer_phone,
            customer_email,
            public.booking_customer_key(
                customer_phone,
                customer_email,
                id
            ) AS customer_key
        FROM public.appointments
        WHERE business_id = p_business
    ),
    ranked AS (
        SELECT
            *,
            COUNT(*) OVER (
                PARTITION BY customer_key
            ) AS appointment_count,
            MAX(date) OVER (
                PARTITION BY customer_key
            ) AS last_date,
            ROW_NUMBER() OVER (
                PARTITION BY customer_key
                ORDER BY date, "time", id
            ) AS row_number
        FROM keyed
    ),
    filtered AS (
        SELECT *
        FROM ranked
        WHERE row_number = 1
        AND (
            btrim(COALESCE(p_search, '')) = ''
            OR strpos(
                lower(COALESCE(customer_name, '')),
                lower(btrim(p_search))
            ) > 0
            OR strpos(
                lower(COALESCE(customer_email, '')),
                lower(btrim(p_search))
            ) > 0
            OR strpos(
                COALESCE(customer_phone, ''),
                btrim(p_search)
            ) > 0
            OR (
                regexp_replace(
                    COALESCE(p_search, ''), '[^0-9]', '', 'g'
                ) <> ''
                AND strpos(
                    regexp_replace(
                        COALESCE(customer_phone, ''),
                        '[^0-9]', '', 'g'
                    ),
                    regexp_replace(
                        p_search, '[^0-9]', '', 'g'
                    )
                ) > 0
            )
        )
    ),
    page_rows AS (
        SELECT *
        FROM filtered
        ORDER BY date, "time", id
        LIMIT 10
        OFFSET (GREATEST(p_page, 1)::bigint - 1) * 10
    )
    SELECT jsonb_build_object(
        'total', (SELECT COUNT(*) FROM filtered),
        'customers', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'key', customer_key,
                        'name', customer_name,
                        'email', customer_email,
                        'phone', customer_phone,
                        'last', last_date,
                        'count', appointment_count
                    )
                    ORDER BY date, "time", id
                )
                FROM page_rows
            ),
            '[]'::jsonb
        )
    );
$$;

CREATE FUNCTION public.booking_business_customer_history(
    p_business uuid,
    p_customer_key text,
    p_page integer
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
    WITH matched AS (
        SELECT
            id,
            date,
            "time",
            service,
            status
        FROM public.appointments
        WHERE business_id = p_business
        AND public.booking_customer_key(
            customer_phone,
            customer_email,
            id
        ) = p_customer_key
    ),
    page_rows AS (
        SELECT *
        FROM matched
        ORDER BY date DESC NULLS LAST,
                 "time" DESC NULLS LAST,
                 id
        LIMIT 10
        OFFSET (GREATEST(p_page, 1)::bigint - 1) * 10
    )
    SELECT jsonb_build_object(
        'total', (SELECT COUNT(*) FROM matched),

        'completed', (
            SELECT COUNT(*) FROM matched
            WHERE lower(status) = 'completed'
        ),

        'cancelled', (
            SELECT COUNT(*) FROM matched
            WHERE lower(status) IN ('cancelled', 'canceled')
        ),

        'noShows', (
            SELECT COUNT(*) FROM matched
            WHERE lower(status) = 'no_show'
        ),

        'appointments', COALESCE(
            (
                SELECT jsonb_agg(
                    to_jsonb(page_rows)
                    ORDER BY date DESC NULLS LAST,
                             "time" DESC NULLS LAST,
                             id
                )
                FROM page_rows
            ),
            '[]'::jsonb
        )
    );
$$;

REVOKE ALL ON FUNCTION
public.booking_customer_directory(uuid, text, integer)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.booking_business_customer_history(uuid, text, integer)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.booking_customer_directory(uuid, text, integer)
TO service_role;

GRANT EXECUTE ON FUNCTION
public.booking_business_customer_history(uuid, text, integer)
TO service_role;

COMMIT;
