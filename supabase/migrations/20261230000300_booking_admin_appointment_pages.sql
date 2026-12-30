BEGIN;

CREATE FUNCTION public.admin_booking_appointment_page(
    p_business_id uuid DEFAULT NULL,
    p_barber_id uuid DEFAULT NULL,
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
BEGIN
    IF NOT public.is_flowpay_admin() THEN
        RAISE EXCEPTION 'Administrator access required'
            USING ERRCODE = '42501';
    END IF;

    IF p_page IS NULL OR p_page < 0 THEN
        RAISE EXCEPTION 'Invalid page'
            USING ERRCODE = '22023';
    END IF;

    SELECT COUNT(*)
    INTO result_count
    FROM public.appointments a
    WHERE (p_business_id IS NULL OR a.business_id = p_business_id)
    AND (p_barber_id IS NULL OR a.barber_id = p_barber_id);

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
            CASE WHEN b.id IS NOT NULL
                THEN jsonb_build_object('name', b.name)
            END AS barbers,
            CASE WHEN biz.id IS NOT NULL
                THEN jsonb_build_object('name', biz.name)
            END AS businesses
        FROM public.appointments a
        LEFT JOIN public.barbers b ON b.id = a.barber_id
        LEFT JOIN public.businesses biz ON biz.id = a.business_id
        WHERE (p_business_id IS NULL OR a.business_id = p_business_id)
        AND (p_barber_id IS NULL OR a.barber_id = p_barber_id)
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
public.admin_booking_appointment_page(uuid, uuid, integer, boolean)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.admin_booking_appointment_page(uuid, uuid, integer, boolean)
TO authenticated;

COMMIT;
