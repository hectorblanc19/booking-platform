BEGIN;

CREATE TABLE public.booking_payment_reminder_settings (
    business_id uuid PRIMARY KEY
        REFERENCES public.businesses(id) ON DELETE CASCADE,
    enabled boolean NOT NULL DEFAULT false,
    phone text CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
    lang text NOT NULL DEFAULT 'es'
        CHECK (lang IN ('es', 'en')),
    consented_at timestamptz,
    consent_source text,
    CHECK (
        NOT enabled OR (
            phone IS NOT NULL
            AND consented_at IS NOT NULL
            AND NULLIF(BTRIM(consent_source), '') IS NOT NULL
        )
    )
);

CREATE TABLE public.booking_payment_reminder_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL
        REFERENCES public.businesses(id) ON DELETE CASCADE,
    payment_date date NOT NULL,
    due_date date NOT NULL,
    amount numeric(12,2) NOT NULL CHECK (amount > 0),
    currency text NOT NULL DEFAULT 'DOP'
        CHECK (currency = 'DOP'),
    lang text NOT NULL CHECK (lang IN ('es', 'en')),
    status text NOT NULL DEFAULT 'claimed'
        CHECK (status IN ('claimed', 'accepted', 'uncertain', 'skipped')),
    provider_message_sid text UNIQUE,
    claimed_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    CHECK (due_date > payment_date),
    UNIQUE (business_id, due_date)
);

ALTER TABLE public.booking_payment_reminder_settings
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.booking_payment_reminder_log
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.booking_payment_reminder_settings
    FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON public.booking_payment_reminder_log
    FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
