export function billingDate(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) throw Error('Invalid date');

  const date = new Date(value + 'T00:00:00Z');

  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0,10) !== value ||
    value < '2000-01-01' ||
    value > '9999-12-31'
  ) throw Error('Invalid date');

  return value;
}

export function billingToday(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Santo_Domingo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(now).map(
      ({type,value}) => [type,value]
    )
  );

  return billingDate(
    `${parts.year}-${parts.month}-${parts.day}`
  );
}

export function nextMonthlyDue(value) {
  const [year,month,day] =
    billingDate(value).split('-').map(Number);

  const first = new Date(Date.UTC(year,month,1));

  const last = new Date(Date.UTC(
    first.getUTCFullYear(),
    first.getUTCMonth()+1,
    0
  )).getUTCDate();

  first.setUTCDate(Math.min(day,last));

  return billingDate(
    first.toISOString().slice(0,10)
  );
}

export function amountInCents(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{1,6}(?:\.\d{1,2})?$/.test(value)
  ) throw Error('Invalid amount');

  const [whole,fraction=''] = value.split('.');

  const cents =
    Number(whole)*100 +
    Number(fraction.padEnd(2,'0'));

  if (!Number.isSafeInteger(cents) || cents <= 0)
    throw Error('Invalid amount');

  return cents;
}

export function billingStatus(
  account,
  today = billingToday()
) {
  billingDate(today);

  if (!account) return 'unconfigured';

  if (account.mode === 'complimentary')
    return 'complimentary';

  if (
    account.mode !== 'monthly' ||
    !Number.isSafeInteger(account.monthly_fee_cents) ||
    account.monthly_fee_cents <= 0
  ) throw Error('Invalid billing account');

  if (account.next_due_date != null)
    return today > billingDate(account.next_due_date)
      ? 'overdue' : 'paid';

  if (
    account.trial_start_date != null ||
    account.trial_end_date != null
  ) {
    const start = billingDate(account.trial_start_date);
    const end = billingDate(account.trial_end_date);

    if (start > end) throw Error('Invalid trial');

    return today < start
      ? 'trial_scheduled'
      : today <= end
        ? 'trial'
        : 'trial_expired';
  }

  return 'never_paid';
}
