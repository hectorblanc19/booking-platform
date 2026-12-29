BEGIN;

ALTER TABLE public.business_payment_settings
ADD COLUMN currency text NOT NULL DEFAULT 'DOP'
CHECK (currency IN ('DOP', 'USD'));

COMMIT;
