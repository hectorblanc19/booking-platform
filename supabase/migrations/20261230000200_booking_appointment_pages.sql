BEGIN;

CREATE INDEX appointments_business_barber_date_idx
ON public.appointments (
    business_id, barber_id, date, "time", id
);

CREATE INDEX appointments_business_provider_date_idx
ON public.appointments (
    business_id, provider_id, date, "time", id
);

CREATE FUNCTION public.booking_business_appointment_groups(
    p_business uuid,
    p_legacy boolean,
    p_professional uuid,
    p_date date,
    p_month date,
    p_pages jsonb
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
    WITH filtered AS (
        SELECT
            id,
            business_id,
            barber_id,
            provider_id,
            date,
            "time",
            customer_name,
            customer_phone,
            customer_email,
            service,
            status,
            lang,
            notes,
            guest_count,
            pickup_location,
            is_group_booking,
            price,
            currency,

            COALESCE(
                (
                    CASE
                        WHEN p_legacy THEN barber_id
                        ELSE provider_id
                    END
                )::text,
                'null'
            ) AS group_key

        FROM public.appointments
        WHERE business_id = p_business

        AND (
            p_professional IS NULL
            OR (
                CASE
                    WHEN p_legacy THEN barber_id
                    ELSE provider_id
                END
            ) = p_professional
        )

        AND (p_date IS NULL OR date = p_date)

        AND (
            p_month IS NULL
            OR (
                date >= p_month
                AND date < p_month + INTERVAL '1 month'
            )
        )
    ),

    ranked AS (
        SELECT *,
            ROW_NUMBER() OVER (
                PARTITION BY group_key
                ORDER BY date, "time", id
            ) AS position
        FROM filtered
    ),

    group_pages AS (
        SELECT
            group_key,
            COUNT(*) AS total,

            LEAST(
                GREATEST(
                    COALESCE(
                        (p_pages->>group_key)::bigint,
                        0
                    ),
                    0
                ),
                (COUNT(*) - 1) / 20
            ) AS page

        FROM filtered
        GROUP BY group_key
    ),

    page_rows AS (
        SELECT
            ranked.*,
            group_pages.total,
            group_pages.page

        FROM ranked

        JOIN group_pages
            ON group_pages.group_key = ranked.group_key

        WHERE ranked.position > group_pages.page * 20
        AND ranked.position <= (group_pages.page + 1) * 20
    ),

    grouped AS (
        SELECT
            group_key,
            total,
            page,

            jsonb_agg(
                to_jsonb(page_rows)
                - 'group_key'
                - 'position'
                - 'total'
                - 'page'
                ORDER BY position
            ) AS appointments

        FROM page_rows
        GROUP BY group_key, total, page
    ),

    months AS (
        SELECT DISTINCT to_char(date, 'YYYY-MM') AS month
        FROM public.appointments
        WHERE business_id = p_business
        AND date IS NOT NULL
    )

    SELECT jsonb_build_object(
        'total', (
            SELECT COUNT(*) FROM filtered
        ),

        'groups', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'key', group_key,
                        'total', total,
                        'page', page,
                        'appointments', appointments
                    )
                    ORDER BY group_key
                )
                FROM grouped
            ),
            '[]'::jsonb
        ),

        'months', COALESCE(
            (
                SELECT jsonb_agg(month ORDER BY month)
                FROM months
            ),
            '[]'::jsonb
        )
    );
$$;

REVOKE ALL ON FUNCTION
public.booking_business_appointment_groups(
    uuid, boolean, uuid, date, date, jsonb
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.booking_business_appointment_groups(
    uuid, boolean, uuid, date, date, jsonb
)
TO service_role;

COMMIT;
