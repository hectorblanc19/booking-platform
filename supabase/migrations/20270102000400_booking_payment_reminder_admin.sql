BEGIN;

ALTER TABLE public.booking_payment_reminder_settings
    ADD COLUMN revision integer NOT NULL DEFAULT 1,
    ADD COLUMN configured_by uuid,
    ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

CREATE FUNCTION public.booking_admin_get_payment_reminder(
    p_actor_id uuid,
    p_business_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    settings jsonb;
    history jsonb;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.admins WHERE user_id = p_actor_id
    ) THEN
        RAISE EXCEPTION 'Administrator required' USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.businesses WHERE id = p_business_id
    ) THEN
        RAISE EXCEPTION 'Business unavailable' USING ERRCODE = 'P0002';
    END IF;

    SELECT to_jsonb(s) - 'configured_by' INTO settings
    FROM public.booking_payment_reminder_settings s
    WHERE business_id = p_business_id;

    SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb)
    INTO history
    FROM (
        SELECT due_date, amount, currency, lang, status, claimed_at
        FROM public.booking_payment_reminder_log
        WHERE business_id = p_business_id
        ORDER BY claimed_at DESC
        LIMIT 20
    ) r;

    RETURN jsonb_build_object(
        'settings', COALESCE(settings, jsonb_build_object(
            'enabled', false,
            'lang', 'es',
            'revision', 0
        )),
        'history', history
    );
END;
$$;

CREATE FUNCTION public.booking_admin_save_payment_reminder(
    p_actor_id uuid,
    p_business_id uuid,
    p_expected_revision integer,
    p_enabled boolean,
    p_phone text,
    p_lang text,
    p_consent_source text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    current_revision integer;
    new_revision integer;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.admins WHERE user_id = p_actor_id
    ) THEN
        RAISE EXCEPTION 'Administrator required' USING ERRCODE = '42501';
    END IF;

    IF p_enabled IS NULL OR p_lang IS NULL
       OR p_lang NOT IN ('es','en')
       OR p_expected_revision IS NULL
       OR p_expected_revision < 0
       OR p_expected_revision >= 2147483647 THEN
        RAISE EXCEPTION 'Invalid settings' USING ERRCODE = '22023';
    END IF;

    IF p_enabled AND (
        p_phone IS NULL
        OR p_phone !~ '^\+[1-9][0-9]{7,14}$'
        OR NULLIF(btrim(p_consent_source), '') IS NULL
        OR length(p_consent_source) > 250
    ) THEN
        RAISE EXCEPTION 'Consent and valid phone required'
            USING ERRCODE = '22023';
    END IF;

    PERFORM 1 FROM public.businesses
    WHERE id = p_business_id FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Business unavailable' USING ERRCODE = 'P0002';
    END IF;

    SELECT revision INTO current_revision
    FROM public.booking_payment_reminder_settings
    WHERE business_id = p_business_id
    FOR UPDATE;

    IF COALESCE(current_revision, 0) <> p_expected_revision THEN
        RAISE EXCEPTION 'Settings changed' USING ERRCODE = '40001';
    END IF;

    INSERT INTO public.booking_payment_reminder_settings (
        business_id, enabled, phone, lang,
        consented_at, consent_source, configured_by,
        revision, updated_at
    )
    VALUES (
        p_business_id, p_enabled,
        CASE WHEN p_enabled THEN p_phone END,
        p_lang,
        CASE WHEN p_enabled THEN now() END,
        CASE WHEN p_enabled THEN btrim(p_consent_source) END,
        p_actor_id, p_expected_revision + 1, now()
    )
    ON CONFLICT (business_id) DO UPDATE SET
        enabled = EXCLUDED.enabled,
        phone = EXCLUDED.phone,
        lang = EXCLUDED.lang,
        consented_at = EXCLUDED.consented_at,
        consent_source = EXCLUDED.consent_source,
        configured_by = EXCLUDED.configured_by,
        revision = EXCLUDED.revision,
        updated_at = EXCLUDED.updated_at
    RETURNING revision INTO new_revision;

    RETURN new_revision;
END;
$$;

REVOKE ALL ON FUNCTION
    public.booking_admin_get_payment_reminder(uuid,uuid)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.booking_admin_save_payment_reminder(uuid,uuid,integer,boolean,text,text,text)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.booking_admin_get_payment_reminder(uuid,uuid)
    TO service_role;

GRANT EXECUTE ON FUNCTION
    public.booking_admin_save_payment_reminder(uuid,uuid,integer,boolean,text,text,text)
    TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
