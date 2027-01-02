function parseDate(value) {
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Invalid billing date");
  }

  const date = new Date(value + "T00:00:00Z");

  if (!Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value) {
    throw new Error("Invalid billing date");
  }

  return date;
}

export function nextBillingDate(value) {
  const date = parseDate(value);
  const day = date.getUTCDate();

  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 1);

  const lastDay = new Date(date);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1);
  lastDay.setUTCDate(0);

  date.setUTCDate(Math.min(day, lastDay.getUTCDate()));

  return date.toISOString().slice(0, 10);
}

export function reminderDate(lastPaymentDate) {
  const date = parseDate(nextBillingDate(lastPaymentDate));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function businessLocalTime(now, timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(now);

  const p = Object.fromEntries(
    parts.map(x => [x.type, x.value])
  );

  return {
    date: `${p.year}-${p.month}-${p.day}`,
    hour: Number(p.hour),
    minute: Number(p.minute)
  };
}

export function eligiblePaymentReminder(
  business, settings, latestPaymentDate, now = new Date()
) {
  try {
    if (!business || !settings ||
        !business.id ||
        settings.business_id !== business.id ||
        business.billing_enabled !== true ||
        business.is_blocked !== false ||
        settings.enabled !== true) {
      return null;
    }

    if (!settings.consented_at ||
        !Number.isFinite(Date.parse(settings.consented_at)) ||
        Date.parse(settings.consented_at) > now.getTime()) {
      return null;
    }

    if (!/^\+[1-9]\d{7,14}$/.test(settings.phone || "") ||
        !["es", "en"].includes(settings.lang)) {
      return null;
    }

    const amount = Number(business.monthly_fee);

    if (!Number.isFinite(amount) || amount <= 0 ||
        !business.last_payment_date ||
        latestPaymentDate !== business.last_payment_date ||
        !business.timezone) {
      return null;
    }

    const local = businessLocalTime(now, business.timezone);
    const due = nextBillingDate(business.last_payment_date);

    if (local.date !== reminderDate(business.last_payment_date) ||
        local.hour !== 10) {
      return null;
    }

    return {
      business_id: business.id,
      payment_date: business.last_payment_date,
      due_date: due,
      amount,
      currency: "DOP",
      phone: settings.phone,
      lang: settings.lang
    };
  } catch {
    return null;
  }
}
