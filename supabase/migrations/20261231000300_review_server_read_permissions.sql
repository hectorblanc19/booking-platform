BEGIN;

GRANT SELECT (
    id,
    appointment_id,
    business_id,
    rating,
    review_text,
    created_at
)
ON public.ratings TO service_role;

GRANT SELECT (business_id, published)
ON public.business_profile_settings TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
