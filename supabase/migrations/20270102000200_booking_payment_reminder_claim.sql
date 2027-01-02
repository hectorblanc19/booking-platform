BEGIN;

CREATE FUNCTION public.booking_claim_payment_reminder(
    p_business_id uuid,
    p_now timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    b public.businesses%ROWTYPE;
    s public.booking_payment_reminder_settings%ROWTYPE;
    latest_payment date;
    local_now timestamp;
    due_date_value date;
    claim_id uuid;
BEGIN
    IF p_now IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT * INTO b
    FROM public.businesses
    WHERE id = p_business_id
    FOR UPDATE;

    IF NOT FOUND
       OR b.billing_enabled IS DISTINCT FROM true
       OR b.is_blocked IS DISTINCT FROM false
       OR b.monthly_fee IS NULL
       OR NOT (b.monthly_fee > 0 AND b.monthly_fee <= 9999999999.99)
       OR b.monthly_fee <> round(b.monthly_fee, 2)
       OR b.last_payment_date IS NULL
       OR NULLIF(btrim(b.name), '') IS NULL
       OR b.timezone IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT * INTO s
    FROM public.booking_payment_reminder_settings
    WHERE business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND
       OR NOT s.enabled
       OR s.consented_at IS NULL
       OR s.consented_at > p_now THEN
        RETURN NULL;
    END IF;

    SELECT MAX(payment_date) INTO latest_payment
    FROM public.business_payments
    WHERE business_id = p_business_id;

    IF latest_payment IS DISTINCT FROM b.last_payment_date THEN
        RETURN NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_timezone_names
        WHERE name = b.timezone
    ) THEN
        RETURN NULL;
    END IF;

    local_now := p_now AT TIME ZONE b.timezone;
    due_date_value := (latest_payment + interval '1 month')::date;

    IF local_now::date <> due_date_value - 1
       OR EXTRACT(HOUR FROM local_now) <> 10 THEN
        RETURN NULL;
    END IF;

    INSERT INTO public.booking_payment_reminder_log (
        business_id, payment_date, due_date, amount, lang
    )
    VALUES (
        b.id, latest_payment, due_date_value, b.monthly_fee, s.lang
    )
    ON CONFLICT (business_id, due_date) DO NOTHING
    RETURNING id INTO claim_id;

    IF claim_id IS NULL THEN
        RETURN NULL;
    END IF;

    RETURN jsonb_build_object(
        'claim_id', claim_id,
        'business_id', b.id,
        'business_name', b.name,
        'amount', b.monthly_fee,
        'currency', 'DOP',
        'due_date', due_date_value,
        'phone', s.phone,
        'lang', s.lang
    );
END;
$$;

REVOKE ALL ON FUNCTION
    public.booking_claim_payment_reminder(uuid,timestamptz)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.booking_claim_payment_reminder(uuid,timestamptz)
    TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
