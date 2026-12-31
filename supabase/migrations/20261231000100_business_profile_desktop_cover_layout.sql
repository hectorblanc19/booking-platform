BEGIN;

ALTER TABLE public.business_profile_settings
ADD COLUMN desktop_cover_layout text NOT NULL
DEFAULT 'banner'
CHECK (desktop_cover_layout IN ('banner', 'full'));

NOTIFY pgrst, 'reload schema';

COMMIT;
