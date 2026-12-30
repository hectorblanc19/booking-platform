BEGIN;

CREATE FUNCTION public.admin_booking_professional_options()
RETURNS TABLE (
    id text,
    name text,
    business_name text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.is_flowpay_admin() THEN
        RAISE EXCEPTION 'Administrator access required'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        'provider:' || p.id::text,
        p.name,
        biz.name
    FROM public.providers p
    LEFT JOIN public.businesses biz ON biz.id = p.business_id

    UNION ALL

    SELECT
        'barber:' || b.id::text,
        b.name,
        biz.name
    FROM public.barbers b
    LEFT JOIN public.businesses biz ON biz.id = b.business_id;
END;
$$;

CREATE FUNCTION public.admin_booking_professional_page(
    p_business_id uuid DEFAULT NULL,
    p_professional_key text DEFAULT NULL,
    p_page integer DEFAULT 0,
    p_count_only boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    result_count bigint;
    result_rows jsonb;
    professional_kind text;
    professional_id uuid;
BEGIN
    IF NOT public.is_flowpay_admin() THEN
        RAISE EXCEPTION 'Administrator access required'
            USING ERRCODE = '42501';
    END IF;

    IF p_page IS NULL OR p_page < 0 THEN
        RAISE EXCEPTION 'Invalid page'
            USING ERRCODE = '22023';
    END IF;

    IF p_professional_key IS NOT NULL
        AND p_professional_key <> 'unassigned' THEN

        IF p_professional_key !~
            '^(provider|barber):[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        THEN
            RAISE EXCEPTION 'Invalid professional filter'
                USING ERRCODE = '22023';
        END IF;

        professional_kind := split_part(p_professional_key, ':', 1);
        professional_id := split_part(p_professional_key, ':', 2)::uuid;
    END IF;

    SELECT COUNT(*) INTO result_count
    FROM public.appointments a
    WHERE (p_business_id IS NULL OR a.business_id = p_business_id)
    AND (
        p_professional_key IS NULL
        OR (p_professional_key = 'unassigned'
            AND a.provider_id IS NULL AND a.barber_id IS NULL)
        OR (professional_kind = 'provider'
            AND a.provider_id = professional_id)
        OR (professional_kind = 'barber'
            AND a.barber_id = professional_id)
    );

    IF p_count_only THEN
        RETURN jsonb_build_object(
            'count', result_count,
            'appointments', '[]'::jsonb
        );
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            to_jsonb(r)
            ORDER BY r.date DESC NULLS LAST,
                     r.time DESC NULLS LAST,
                     r.id
        ),
        '[]'::jsonb
    )
    INTO result_rows
    FROM (
        SELECT
            a.id,
            a.date,
            a.time,
            a.customer_name,
            a.service,
            CASE
                WHEN a.provider_id IS NOT NULL
                    THEN COALESCE(p.name, 'Professional unavailable')
                WHEN a.barber_id IS NOT NULL
                    THEN COALESCE(b.name, 'Professional unavailable')
                ELSE 'Unassigned'
            END AS professional_name,
            CASE WHEN biz.id IS NOT NULL
                THEN jsonb_build_object('name', biz.name)
            END AS businesses
        FROM public.appointments a
        LEFT JOIN public.providers p ON p.id = a.provider_id
        LEFT JOIN public.barbers b ON b.id = a.barber_id
        LEFT JOIN public.businesses biz ON biz.id = a.business_id
        WHERE (p_business_id IS NULL OR a.business_id = p_business_id)
        AND (
            p_professional_key IS NULL
            OR (p_professional_key = 'unassigned'
                AND a.provider_id IS NULL AND a.barber_id IS NULL)
            OR (professional_kind = 'provider'
                AND a.provider_id = professional_id)
            OR (professional_kind = 'barber'
                AND a.barber_id = professional_id)
        )
        ORDER BY a.date DESC NULLS LAST,
                 a.time DESC NULLS LAST,
                 a.id
        LIMIT 50
        OFFSET (p_page::bigint * 50)
    ) r;

    RETURN jsonb_build_object(
        'count', result_count,
        'appointments', result_rows
    );
END;
$$;

REVOKE ALL ON FUNCTION
public.admin_booking_professional_options()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
public.admin_booking_professional_page(uuid, text, integer, boolean)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.admin_booking_professional_options()
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.admin_booking_professional_page(uuid, text, integer, boolean)
TO authenticated;

COMMIT;
