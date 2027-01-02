import test from "node:test";
import assert from "node:assert/strict";
import { eligiblePaymentReminder } from "../lib/payment-reminder-rules.mjs";

const business = {
  id: "test-business",
  billing_enabled: true,
  is_blocked: false,
  monthly_fee: 750,
  last_payment_date: "2026-12-03",
  timezone: "America/Santo_Domingo"
};

const settings = {
  business_id: business.id,
  enabled: true,
  consented_at: "2026-12-01T12:00:00Z",
  phone: "+12025550100",
  lang: "es"
};

const now = new Date("2027-01-02T14:00:00Z");

function check(b = {}, s = {}, paid = "2026-12-03", time = now) {
  return eligiblePaymentReminder(
    { ...business, ...b },
    { ...settings, ...s },
    paid,
    time
  );
}

test("Eligible monthly reminder", () => {
  const result = check();
  assert.equal(result.due_date, "2027-01-03");
  assert.equal(result.amount, 750);
  assert.equal(result.currency, "DOP");
});

test("English language supported", () => {
  assert.equal(check({}, { lang: "en" }).lang, "en");
});

const cases = [
  ["Billing disabled", { billing_enabled: false }, {}],
  ["Blocked business", { is_blocked: true }, {}],
  ["Reminder disabled", {}, { enabled: false }],
  ["Missing consent", {}, { consented_at: null }],
  ["Future consent", {}, { consented_at: "2027-02-01" }],
  ["Invalid phone", {}, { phone: "123" }],
  ["Invalid language", {}, { lang: "xx" }],
  ["Zero monthly fee", { monthly_fee: 0 }, {}],
  ["Missing payment date", { last_payment_date: null }, {}],
  ["Different business", {}, { business_id: "other-business" }],
  ["Invalid time zone", { timezone: "Invalid/Zone" }, {}]
];

for (const [name, b, s] of cases) {
  test(name, () => assert.equal(check(b, s), null));
}

test("New payment already recorded", () => {
  assert.equal(check({}, {}, "2027-01-02"), null);
});

test("Missing payment history", () => {
  assert.equal(check({}, {}, null), null);
});

test("Outside delivery hour", () => {
  assert.equal(check({}, {}, "2026-12-03",
    new Date("2027-01-02T16:00:00Z")), null);
});

test("Wrong reminder day", () => {
  assert.equal(check({}, {}, "2026-12-03",
    new Date("2027-01-01T14:00:00Z")), null);
});
