BEGIN;

CREATE TABLE public.loyalty_billing_accounts (
    business_id text PRIMARY KEY
        CHECK (business_id ~ '^[a-zA-Z0-9_-]{1,100}$'),

    business_name text NOT NULL
        CHECK (char_length(trim(business_name)) BETWEEN 1 AND 250),

    mode text NOT NULL
        CHECK (mode IN ('monthly', 'complimentary')),

    monthly_fee_cents integer,

    trial_start_date date,
    trial_end_date date,

    last_payment_date date,
    next_due_date date,

    revision integer NOT NULL DEFAULT 1
        CHECK (revision > 0),

    updated_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),

    CHECK (
        (
            mode = 'monthly'
            AND monthly_fee_cents IS NOT NULL
            AND monthly_fee_cents BETWEEN 1 AND 99999999
        )
        OR (
            mode = 'complimentary'
            AND monthly_fee_cents IS NULL
            AND trial_start_date IS NULL
            AND trial_end_date IS NULL
        )
    ),

    CHECK (
        (trial_start_date IS NULL AND trial_end_date IS NULL)
        OR (
            trial_start_date IS NOT NULL
            AND trial_end_date IS NOT NULL
            AND trial_end_date >= trial_start_date
            AND trial_start_date >= DATE '2000-01-01'
            AND trial_end_date <= DATE '9999-12-31'
        )
    ),

    CHECK (
        (last_payment_date IS NULL AND next_due_date IS NULL)
        OR (
            last_payment_date IS NOT NULL
            AND next_due_date IS NOT NULL
            AND last_payment_date >= DATE '2000-01-01'
            AND next_due_date <= DATE '9999-12-31'
            AND next_due_date > last_payment_date
        )
    )
);

CREATE TABLE public.loyalty_billing_payments (
    business_id text NOT NULL
        REFERENCES public.loyalty_billing_accounts(business_id),

    request_id uuid NOT NULL,

    amount_cents integer NOT NULL
        CHECK (amount_cents BETWEEN 1 AND 99999999),

    payment_date date NOT NULL
        CHECK (payment_date >= DATE '2000-01-01'),

    next_due_date date NOT NULL
        CHECK (
            next_due_date > payment_date
            AND next_due_date <= DATE '9999-12-31'
        ),

    payment_method text NOT NULL
        CHECK (
            payment_method IN (
                'bank_transfer',
                'cash',
                'card',
                'other'
            )
        ),

    reference text
        CHECK (
            reference IS NULL
            OR char_length(trim(reference)) BETWEEN 1 AND 150
        ),

    note text
        CHECK (
            note IS NULL
            OR char_length(note) <= 500
        ),

    recorded_by uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),

    PRIMARY KEY (business_id, request_id)
);

CREATE INDEX loyalty_billing_payments_date_idx
    ON public.loyalty_billing_payments(payment_date DESC);

CREATE UNIQUE INDEX loyalty_billing_transfer_reference_idx
    ON public.loyalty_billing_payments(
        business_id,
        lower(trim(reference))
    )
    WHERE payment_method = 'bank_transfer'
      AND reference IS NOT NULL;

ALTER TABLE public.loyalty_billing_accounts
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.loyalty_billing_payments
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.loyalty_billing_accounts
    FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON TABLE public.loyalty_billing_payments
    FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE
    ON TABLE public.loyalty_billing_accounts
    TO service_role;

GRANT SELECT, INSERT
    ON TABLE public.loyalty_billing_payments
    TO service_role;

CREATE FUNCTION public.loyalty_billing_save(
    p_business_id text,
    p_business_name text,
    p_expected_revision integer,
    p_mode text,
    p_monthly_fee_cents integer,
    p_trial_start_date date,
    p_trial_end_date date,
    p_actor_id uuid
)
RETURNS public.loyalty_billing_accounts
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_account public.loyalty_billing_accounts;
BEGIN

    IF NOT EXISTS (
        SELECT 1 FROM public.admins a
        WHERE a.user_id::text = p_actor_id::text
    ) THEN
        RAISE EXCEPTION 'Administrator required'
            USING ERRCODE = '42501';
    END IF;

    IF p_expected_revision IS NULL
       OR p_expected_revision < 0 THEN
        RAISE EXCEPTION 'Invalid revision';
    END IF;

    IF p_expected_revision = 0 THEN

        INSERT INTO public.loyalty_billing_accounts (
            business_id, business_name, mode,
            monthly_fee_cents, trial_start_date,
            trial_end_date, updated_by
        )
        VALUES (
            p_business_id, p_business_name, p_mode,
            p_monthly_fee_cents, p_trial_start_date,
            p_trial_end_date, p_actor_id
        )
        ON CONFLICT (business_id) DO NOTHING
        RETURNING * INTO v_account;

    ELSE

        UPDATE public.loyalty_billing_accounts
        SET business_name = p_business_name,
            mode = p_mode,
            monthly_fee_cents = p_monthly_fee_cents,
            trial_start_date = p_trial_start_date,
            trial_end_date = p_trial_end_date,
            updated_by = p_actor_id,
            updated_at = now(),
            revision = revision + 1
        WHERE business_id = p_business_id
          AND revision = p_expected_revision
        RETURNING * INTO v_account;

    END IF;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Billing settings changed'
            USING ERRCODE = '40001';
    END IF;

    RETURN v_account;
END;
$$;

CREATE FUNCTION public.loyalty_billing_record_payment(
    p_business_id text,
    p_request_id uuid,
    p_expected_revision integer,
    p_amount_cents integer,
    p_payment_date date,
    p_payment_method text,
    p_reference text,
    p_note text,
    p_actor_id uuid
)
RETURNS public.loyalty_billing_payments
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_account public.loyalty_billing_accounts;
    v_payment public.loyalty_billing_payments;
    v_today date;
    v_base date;
    v_due date;
BEGIN

    IF NOT EXISTS (
        SELECT 1 FROM public.admins a
        WHERE a.user_id::text = p_actor_id::text
    ) THEN
        RAISE EXCEPTION 'Administrator required'
            USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_account
    FROM public.loyalty_billing_accounts
    WHERE business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Billing not configured';
    END IF;

    SELECT * INTO v_payment
    FROM public.loyalty_billing_payments
    WHERE business_id = p_business_id
      AND request_id = p_request_id;

    IF FOUND THEN

        IF v_payment.recorded_by IS DISTINCT FROM p_actor_id
           OR v_payment.amount_cents IS DISTINCT FROM p_amount_cents
           OR v_payment.payment_date IS DISTINCT FROM p_payment_date
           OR v_payment.payment_method IS DISTINCT FROM p_payment_method
           OR v_payment.reference IS DISTINCT FROM p_reference
           OR v_payment.note IS DISTINCT FROM p_note THEN

            RAISE EXCEPTION 'Payment request conflict'
                USING ERRCODE = '40001';

        END IF;

        RETURN v_payment;

    END IF;

    IF v_account.revision IS DISTINCT FROM p_expected_revision THEN
        RAISE EXCEPTION 'Billing settings changed'
            USING ERRCODE = '40001';
    END IF;

    IF v_account.mode <> 'monthly' THEN
        RAISE EXCEPTION 'Monthly billing required';
    END IF;

    v_today := (now() AT TIME ZONE 'America/Santo_Domingo')::date;

    IF p_payment_date IS NULL
       OR p_payment_date > v_today
       OR p_payment_date < DATE '2000-01-01'
       OR (
           v_account.last_payment_date IS NOT NULL
           AND p_payment_date < v_account.last_payment_date
       ) THEN

        RAISE EXCEPTION 'Invalid payment date';

    END IF;

    v_base := greatest(
        p_payment_date,
        coalesce(
            v_account.next_due_date,
            v_account.trial_end_date,
            p_payment_date
        )
    );

    v_due := (v_base + interval '1 month')::date;

    INSERT INTO public.loyalty_billing_payments (
        business_id, request_id, amount_cents,
        payment_date, next_due_date,
        payment_method, reference, note, recorded_by
    )
    VALUES (
        p_business_id, p_request_id, p_amount_cents,
        p_payment_date, v_due,
        p_payment_method, p_reference, p_note, p_actor_id
    )
    RETURNING * INTO v_payment;

    UPDATE public.loyalty_billing_accounts
    SET last_payment_date = p_payment_date,
        next_due_date = v_due,
        revision = revision + 1,
        updated_by = p_actor_id,
        updated_at = now()
    WHERE business_id = p_business_id;

    RETURN v_payment;

END;
$$;

REVOKE ALL ON FUNCTION public.loyalty_billing_save(
    text,text,integer,text,integer,date,date,uuid
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.loyalty_billing_save(
    text,text,integer,text,integer,date,date,uuid
) TO service_role;

REVOKE ALL ON FUNCTION public.loyalty_billing_record_payment(
    text,uuid,integer,integer,date,text,text,text,uuid
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.loyalty_billing_record_payment(
    text,uuid,integer,integer,date,text,text,text,uuid
) TO service_role;

COMMIT;
