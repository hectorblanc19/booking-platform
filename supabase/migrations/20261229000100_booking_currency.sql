BEGIN;

ALTER TABLE public.businesses
ADD COLUMN currency text NOT NULL DEFAULT 'DOP'
CHECK (currency IN ('DOP', 'USD'));

ALTER TABLE public.appointments
ADD COLUMN currency text NOT NULL DEFAULT 'DOP'
CHECK (currency IN ('DOP', 'USD'));

ALTER TABLE public.appointments
ALTER COLUMN currency DROP DEFAULT;

CREATE FUNCTION public.set_booking_currency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    expected_currency text;
BEGIN
    IF NEW.business_id IS NULL THEN
        expected_currency := 'DOP';
    ELSE
        SELECT currency
        INTO expected_currency
        FROM public.businesses
        WHERE id = NEW.business_id
        FOR SHARE;

        IF expected_currency IS NULL THEN
            RAISE EXCEPTION 'Business currency unavailable';
        END IF;
    END IF;

    IF NEW.currency IS NOT NULL
       AND NEW.currency <> expected_currency THEN
        RAISE EXCEPTION 'Appointment currency mismatch';
    END IF;

    NEW.currency := expected_currency;

    RETURN NEW;
END;
$$;

CREATE TRIGGER set_booking_currency_trigger
BEFORE INSERT ON public.appointments
FOR EACH ROW
EXECUTE FUNCTION public.set_booking_currency();

CREATE FUNCTION public.protect_booking_currency()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.currency IS DISTINCT FROM OLD.currency THEN
        RAISE EXCEPTION 'Original appointment currency cannot be changed';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER protect_booking_currency_trigger
BEFORE UPDATE OF currency ON public.appointments
FOR EACH ROW
EXECUTE FUNCTION public.protect_booking_currency();

COMMIT;
