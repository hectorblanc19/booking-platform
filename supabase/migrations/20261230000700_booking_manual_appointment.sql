BEGIN;

CREATE FUNCTION public.booking_create_manual_appointment(
    p_data jsonb,
    p_is_barber boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_business uuid;
    v_provider uuid;
    v_barber uuid;
    v_date date;
    v_time time;
    v_duration integer;
    v_price numeric;
    v_currency text;
    v_id uuid;
    v_secret text;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    v_business := (p_data->>'business_id')::uuid;
    v_provider := (p_data->>'provider_id')::uuid;
    v_barber := (p_data->>'barber_id')::uuid;
    v_date := (p_data->>'date')::date;
    v_time := (p_data->>'time')::time;
    v_duration := COALESCE((p_data->>'duration')::integer, 60);
    v_price := (p_data->>'price')::numeric;

    SELECT b.currency INTO v_currency
    FROM public.businesses b
    WHERE b.id = v_business
    AND b.is_blocked IS NOT TRUE
    AND (
        b.owner_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.admins ad
            WHERE ad.user_id = auth.uid()
        )
    );

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Business access denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_is_barber IS NULL
        OR (p_is_barber AND v_provider IS NOT NULL)
        OR (NOT p_is_barber AND v_barber IS NOT NULL)
    THEN
        RAISE EXCEPTION 'Invalid professional selection';
    END IF;

    IF v_provider IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.providers p
        WHERE p.id = v_provider
        AND p.business_id = v_business
    ) THEN
        RAISE EXCEPTION 'Provider does not belong to business'
            USING ERRCODE = '42501';
    END IF;

    IF v_barber IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.barbers b
        WHERE b.id = v_barber
        AND b.business_id = v_business
        AND b.active IS TRUE
    ) THEN
        RAISE EXCEPTION 'Barber does not belong to business'
            USING ERRCODE = '42501';
    END IF;

    IF v_date IS NULL OR v_time IS NULL
        OR v_duration NOT BETWEEN 1 AND 1440
        OR v_price < 0
        OR NULLIF(btrim(p_data->>'service'), '') IS NULL
        OR NULLIF(btrim(p_data->>'customer_name'), '') IS NULL
        OR NULLIF(btrim(p_data->>'customer_phone'), '') IS NULL
    THEN
        RAISE EXCEPTION 'Invalid appointment details';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            'manual-booking:' || v_business::text ||
            ':' || v_date::text, 0
        )
    );

    IF EXISTS (
        SELECT 1
        FROM public.appointments a
        WHERE a.business_id = v_business
        AND a.date = v_date
        AND a.status = 'confirmed'
        AND (v_provider IS NULL OR a.provider_id = v_provider)
        AND (v_barber IS NULL OR a.barber_id = v_barber)
        AND (
            (
                p_is_barber
                AND date_trunc('minute', a.date + a.time) =
                    date_trunc('minute', v_date + v_time)
            )
            OR (
                NOT p_is_barber
                AND v_date + v_time <
                    a.date + a.time +
                    make_interval(mins =>
                        CASE WHEN a.duration > 0
                            THEN a.duration ELSE 30 END)
                AND a.date + a.time <
                    v_date + v_time +
                    make_interval(mins => v_duration)
            )
        )
    ) THEN
        RAISE EXCEPTION 'Appointment time unavailable'
            USING ERRCODE = '23505';
    END IF;

    v_secret := gen_random_uuid()::text;

    INSERT INTO public.appointments (
        business_id, barber_id, provider_id,
        service, date, time, duration, price,
        currency, customer_name, customer_phone,
        customer_email, status, secret_link, lang,
        whatsapp_reminder_sent
    )
    VALUES (
        v_business, v_barber, v_provider,
        btrim(p_data->>'service'), v_date, v_time,
        v_duration, v_price, v_currency,
        btrim(p_data->>'customer_name'),
        btrim(p_data->>'customer_phone'),
        NULLIF(btrim(p_data->>'customer_email'), ''),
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
    public.booking_create_manual_appointment(jsonb, boolean)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.booking_create_manual_appointment(jsonb, boolean)
TO authenticated;

COMMIT;
