BEGIN;

ALTER TABLE public.appointments
ADD COLUMN review_token uuid;

CREATE FUNCTION public.booking_issue_review_token(
    p_appointment uuid
)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
    UPDATE public.appointments
    SET review_token = COALESCE(review_token, gen_random_uuid())
    WHERE id = p_appointment
      AND status = 'completed'
      AND rating_sent IS NOT TRUE
      AND rating_submitted IS NOT TRUE
    RETURNING review_token;
$$;

CREATE FUNCTION public.booking_submit_invited_review(
    p_appointment uuid,
    p_token uuid,
    p_rating integer,
    p_review text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a public.appointments%ROWTYPE;
BEGIN
    IF p_rating IS NULL
       OR p_rating NOT BETWEEN 1 AND 5
       OR length(COALESCE(p_review, '')) > 2000 THEN
        RETURN jsonb_build_object(
            'success', false, 'code', 'INVALID_REVIEW'
        );
    END IF;

    SELECT *
    INTO a
    FROM public.appointments
    WHERE id = p_appointment
    FOR UPDATE;

    IF NOT FOUND
       OR a.status IS DISTINCT FROM 'completed'
       OR a.rating_sent IS NOT TRUE
       OR a.review_token IS DISTINCT FROM p_token THEN
        RETURN jsonb_build_object(
            'success', false, 'code', 'INVALID_INVITATION'
        );
    END IF;

    IF a.rating_submitted IS TRUE OR EXISTS (
        SELECT 1 FROM public.ratings
        WHERE appointment_id = a.id
    ) THEN
        RETURN jsonb_build_object(
            'success', false, 'code', 'ALREADY_RATED'
        );
    END IF;

    INSERT INTO public.ratings (
        appointment_id,
        barber_id,
        business_id,
        customer_id,
        rating,
        review_text
    )
    VALUES (
        a.id,
        a.barber_id,
        a.business_id,
        CASE
            WHEN a.customer_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN a.customer_id::uuid
            ELSE NULL
        END,
        p_rating,
        NULLIF(btrim(p_review), '')
    )
    ON CONFLICT (appointment_id)
    WHERE appointment_id IS NOT NULL
    DO NOTHING;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false, 'code', 'ALREADY_RATED'
        );
    END IF;

    UPDATE public.appointments
    SET rating_submitted = true
    WHERE id = a.id;

    RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.booking_issue_review_token(uuid)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.booking_submit_invited_review(uuid, uuid, integer, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.booking_issue_review_token(uuid)
TO service_role;

GRANT EXECUTE ON FUNCTION public.booking_submit_invited_review(uuid, uuid, integer, text)
TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
