import test from "node:test";
import assert from "node:assert/strict";
import { buildPaymentReminderDelivery } from "../lib/payment-reminder-delivery.mjs";

const templates = {
  es: "HX" + "a".repeat(32),
  en: "HX" + "b".repeat(32)
};

const claim = {
  business_name: "Test Beauty Studio",
  amount: 750,
  currency: "DOP",
  phone: "+12025550100",
  due_date: "2027-01-03",
  lang: "es"
};

test("Spanish template selected", () => {
  const r = buildPaymentReminderDelivery(claim, templates);
  assert.equal(r.contentSid, templates.es);
  assert.equal(r.variables["1"], "Test Beauty Studio");
  assert.equal(r.variables["2"], "RD$750.00");
  assert.match(r.variables["3"], /enero/);
});

test("English template selected", () => {
  const r = buildPaymentReminderDelivery(
    { ...claim, lang: "en" }, templates
  );
  assert.equal(r.contentSid, templates.en);
  assert.match(r.variables["3"], /January/);
});

test("Missing template rejected", () => {
  assert.throws(() => buildPaymentReminderDelivery(claim, {}));
});

test("Duplicate template IDs rejected", () => {
  assert.throws(() => buildPaymentReminderDelivery(claim,
    { es: templates.es, en: templates.es }));
});

for (const changes of [
  { phone: "123" },
  { currency: "USD" },
  { due_date: "2027-02-30" },
  { lang: "xx" },
  { amount: 0 }
]) {
  test("Reject invalid " + Object.keys(changes)[0], () => {
    assert.throws(() => buildPaymentReminderDelivery(
      { ...claim, ...changes }, templates
    ));
  });
}
