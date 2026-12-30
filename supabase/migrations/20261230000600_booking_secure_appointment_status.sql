BEGIN;

CREATE FUNCTION public.booking_set_appointment_status(
    p_appointment_id uuid,
    p_status text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    affected integer;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    IF p_status IS NULL OR p_status NOT IN (
        'completed', 'cancelled', 'no_show'
    ) THEN
        RAISE EXCEPTION 'Invalid appointment status'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.appointments a
    SET status = p_status
    WHERE a.id = p_appointment_id
    AND a.status = 'confirmed'
    AND (
        EXISTS (
            SELECT 1
            FROM public.admins ad
            WHERE ad.user_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1
            FROM public.businesses b
            WHERE b.id = a.business_id
            AND b.owner_id = auth.uid()
            AND b.is_blocked IS NOT TRUE
        )
    );

    GET DIAGNOSTICS affected = ROW_COUNT;

    IF affected <> 1 THEN
        RAISE EXCEPTION 'Appointment unavailable or status changed'
            USING ERRCODE = '42501';
    END IF;

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION
    public.booking_set_appointment_status(uuid, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.booking_set_appointment_status(uuid, text)
TO authenticated;

DROP POLICY IF EXISTS allow_update ON public.appointments;

REVOKE UPDATE ON public.appointments
FROM PUBLIC, anon, authenticated;

COMMIT;
