BEGIN;

CREATE FUNCTION public.booking_payment_reminder_candidates(
    p_after uuid DEFAULT NULL
)
RETURNS TABLE (business_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT s.business_id
    FROM public.booking_payment_reminder_settings s
    JOIN public.businesses b ON b.id = s.business_id
    WHERE s.enabled IS TRUE
      AND b.billing_enabled IS TRUE
      AND b.is_blocked IS FALSE
      AND (p_after IS NULL OR s.business_id > p_after)
    ORDER BY s.business_id
    LIMIT 100;
$$;

CREATE FUNCTION public.booking_finish_payment_reminder(
    p_claim_id uuid,
    p_status text,
    p_message_sid text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF p_status IS NULL OR
       p_status NOT IN ('accepted', 'uncertain', 'skipped') THEN
        RAISE EXCEPTION 'Invalid delivery status';
    END IF;

    IF p_status = 'accepted' THEN
        IF p_message_sid IS NULL OR
           p_message_sid !~ '^(SM|MM)[0-9a-fA-F]{32}$' THEN
            RAISE EXCEPTION 'Invalid message identifier';
        END IF;
    ELSIF p_message_sid IS NOT NULL THEN
        RAISE EXCEPTION 'Unexpected message identifier';
    END IF;

    UPDATE public.booking_payment_reminder_log
    SET status = p_status,
        provider_message_sid = p_message_sid,
        finished_at = clock_timestamp()
    WHERE id = p_claim_id
      AND status = 'claimed';

    RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION
    public.booking_payment_reminder_candidates(uuid)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.booking_finish_payment_reminder(uuid,text,text)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.booking_payment_reminder_candidates(uuid)
    TO service_role;

GRANT EXECUTE ON FUNCTION
    public.booking_finish_payment_reminder(uuid,text,text)
    TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
