BEGIN;

CREATE FUNCTION public.booking_tour_reservation_counts(
    p_business_id uuid,
    p_provider_id uuid,
    p_service_id uuid,
    p_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_name text;
    v_result jsonb;
BEGIN
    SELECT s.name INTO v_name
    FROM public.business_services s
    JOIN public.businesses b ON b.id = s.business_id
    JOIN public.providers p ON p.business_id = b.id
    WHERE b.id = p_business_id
    AND p.id = p_provider_id
    AND s.id = p_service_id
    AND b.is_blocked IS NOT TRUE
    AND lower(b.category) ~ 'tour|excursi'
    AND s.is_active IS TRUE
    AND (s.provider_id IS NULL OR s.provider_id = p.id);

    IF NOT FOUND OR p_date IS NULL THEN
        RAISE EXCEPTION 'Tour unavailable'
            USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(
        jsonb_agg(jsonb_build_object(
            'time', r.departure,
            'service_id', p_service_id,
            'service', v_name,
            'guest_count', r.guests,
            'status', 'confirmed'
        )),
        '[]'::jsonb
    )
    INTO v_result
    FROM (
        SELECT left(a.time::text, 5) AS departure,
            SUM(GREATEST(COALESCE(a.guest_count, 1), 1)) AS guests
        FROM public.appointments a
        WHERE a.business_id = p_business_id
        AND a.provider_id = p_provider_id
        AND a.date = p_date
        AND a.status = 'confirmed'
        AND (
            a.service_id = p_service_id
            OR (a.service_id IS NULL AND a.service = v_name)
        )
        GROUP BY left(a.time::text, 5)
    ) r;

    RETURN v_result;
END;
$$;

CREATE FUNCTION public.booking_create_tour(
    p_data jsonb,
    p_manual boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_business public.businesses%ROWTYPE;
    v_service public.business_services%ROWTYPE;
    v_provider uuid;
    v_date date;
    v_time time;
    v_guests integer;
    v_booked bigint;
    v_id uuid;
    v_secret text;
BEGIN
    v_provider := (p_data->>'provider_id')::uuid;
    v_date := (p_data->>'date')::date;
    v_time := (p_data->>'time')::time;
    v_guests := (p_data->>'guest_count')::integer;

    SELECT b.* INTO v_business
    FROM public.businesses b
    WHERE b.id = (p_data->>'business_id')::uuid
    AND b.is_blocked IS NOT TRUE
    AND lower(b.category) ~ 'tour|excursi';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tour business unavailable';
    END IF;

    IF p_manual IS TRUE AND (
        auth.uid() IS NULL
        OR (
            v_business.owner_id IS DISTINCT FROM auth.uid()
            AND NOT EXISTS (
                SELECT 1 FROM public.admins ad
                WHERE ad.user_id = auth.uid()
            )
        )
    ) THEN
        RAISE EXCEPTION 'Manual booking access denied'
            USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.providers p
        WHERE p.id = v_provider
        AND p.business_id = v_business.id
    ) THEN
        RAISE EXCEPTION 'Invalid tour provider';
    END IF;

    SELECT s.* INTO v_service
    FROM public.business_services s
    WHERE s.id = (p_data->>'service_id')::uuid
    AND s.business_id = v_business.id
    AND s.is_active IS TRUE
    AND (s.provider_id IS NULL OR s.provider_id = v_provider);

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tour service unavailable';
    END IF;

    IF v_date IS NULL OR v_time IS NULL
        OR v_guests IS NULL OR v_guests < 1
        OR COALESCE(v_service.max_guests_per_departure, 0) < v_guests
        OR NULLIF(btrim(p_data->>'customer_name'), '') IS NULL
        OR NULLIF(btrim(p_data->>'customer_phone'), '') IS NULL
        OR NULLIF(btrim(p_data->>'pickup_location'), '') IS NULL
    THEN
        RAISE EXCEPTION 'Invalid tour reservation details';
    END IF;

    v_time := date_trunc('minute', v_date + v_time)::time;

    IF NOT EXISTS (
        SELECT 1
        FROM unnest(v_service.departure_times) AS d(departure)
        WHERE left(d.departure::text, 5) = left(v_time::text, 5)
    ) THEN
        RAISE EXCEPTION 'Invalid departure time';
    END IF;

    IF p_manual IS NOT TRUE AND (
        v_business.timezone IS NULL
        OR v_date + v_time <=
            CURRENT_TIMESTAMP AT TIME ZONE v_business.timezone
    ) THEN
        RAISE EXCEPTION 'Departure already passed';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            'tour:' || v_business.id::text ||
            ':' || v_provider::text ||
            ':' || v_date::text ||
            ':' || v_time::text, 0
        )
    );

    SELECT COALESCE(
        SUM(GREATEST(COALESCE(a.guest_count, 1), 1)), 0
    )
    INTO v_booked
    FROM public.appointments a
    WHERE a.business_id = v_business.id
    AND a.provider_id = v_provider
    AND a.date = v_date
    AND left(a.time::text, 5) = left(v_time::text, 5)
    AND a.status = 'confirmed'
    AND (
        a.service_id = v_service.id
        OR (a.service_id IS NULL AND a.service = v_service.name)
    );

    IF v_booked + v_guests > v_service.max_guests_per_departure THEN
        RAISE EXCEPTION 'Tour capacity exceeded'
            USING ERRCODE = '23505';
    END IF;

    v_secret := gen_random_uuid()::text;

    INSERT INTO public.appointments (
        business_id, provider_id, service_id,
        service, date, time, duration, price, currency,
        customer_name, customer_phone, customer_email,
        guest_count, pickup_location, is_group_booking,
        status, secret_link, lang, whatsapp_reminder_sent
    )
    VALUES (
        v_business.id, v_provider, v_service.id,
        v_service.name, v_date, v_time, v_service.duration,
        v_service.price, v_business.currency,
        btrim(p_data->>'customer_name'),
        btrim(p_data->>'customer_phone'),
        NULLIF(btrim(p_data->>'customer_email'), ''),
        v_guests, btrim(p_data->>'pickup_location'), true,
        'confirmed', v_secret,
        CASE WHEN p_data->>'lang' = 'en'
            THEN 'en' ELSE 'es' END,
        false
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object(
        'id', v_id,
        'secret_link', v_secret
    );
END;
$$;

REVOKE ALL ON FUNCTION
    public.booking_tour_reservation_counts(uuid, uuid, uuid, date)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.booking_tour_reservation_counts(uuid, uuid, uuid, date)
TO anon, authenticated;

REVOKE ALL ON FUNCTION
    public.booking_create_tour(jsonb, boolean)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.booking_create_tour(jsonb, boolean)
TO anon, authenticated;

COMMIT;
