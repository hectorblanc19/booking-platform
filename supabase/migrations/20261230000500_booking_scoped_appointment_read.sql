BEGIN;

CREATE FUNCTION public.booking_can_read_appointment(
    p_business_id uuid,
    p_provider_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT auth.uid() IS NOT NULL
    AND EXISTS (
        SELECT 1
        FROM public.businesses b
        WHERE b.id = p_business_id
        AND b.is_blocked IS NOT TRUE
        AND (
            b.owner_id = auth.uid()
            OR EXISTS (
                SELECT 1
                FROM public.providers p
                WHERE p.id = p_provider_id
                AND p.business_id = b.id
                AND p.user_id = auth.uid()
                AND p.dashboard_access IS TRUE
                AND p.access_status = 'active'
            )
        )
    );
$$;

REVOKE ALL ON FUNCTION
    public.booking_can_read_appointment(uuid, uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.booking_can_read_appointment(uuid, uuid)
TO authenticated;

DROP POLICY IF EXISTS allow_select ON public.appointments;

CREATE POLICY booking_authenticated_appointment_read
ON public.appointments
FOR SELECT
TO authenticated
USING (
    public.booking_can_read_appointment(
        business_id,
        provider_id
    )
);

COMMIT;
