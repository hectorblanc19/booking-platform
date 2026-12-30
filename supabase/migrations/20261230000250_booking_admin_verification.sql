BEGIN;

CREATE OR REPLACE FUNCTION public.is_flowpay_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.admins
        WHERE user_id = (SELECT auth.uid())
    );
$$;

REVOKE ALL ON FUNCTION public.is_flowpay_admin()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_flowpay_admin()
TO authenticated, service_role;

COMMIT;
