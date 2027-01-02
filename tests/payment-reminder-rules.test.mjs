import test from "node:test";
import assert from "node:assert/strict";
import {
  nextBillingDate,
  reminderDate,
  businessLocalTime
} from "../lib/payment-reminder-rules.mjs";

test("Normal monthly renewal", () => {
  assert.equal(nextBillingDate("2027-01-15"), "2027-02-15");
});

test("Short February month", () => {
  assert.equal(nextBillingDate("2027-01-31"), "2027-02-28");
});

test("Leap year February", () => {
  assert.equal(nextBillingDate("2028-01-31"), "2028-02-29");
});

test("December to January renewal", () => {
  assert.equal(nextBillingDate("2026-12-31"), "2027-01-31");
});

test("Reminder one day before renewal", () => {
  assert.equal(reminderDate("2027-01-15"), "2027-02-14");
});

test("Reminder crosses month boundary", () => {
  assert.equal(reminderDate("2027-01-01"), "2027-01-31");
});

test("Invalid payment dates rejected", () => {
  assert.throws(() => nextBillingDate("2027-02-30"));
  assert.throws(() => nextBillingDate(null));
});

test("Dominican Republic and Florida local time", () => {
  const now = new Date("2027-01-02T14:00:00Z");

  assert.equal(businessLocalTime(now, "America/Santo_Domingo").hour, 10);
  assert.equal(businessLocalTime(now, "America/New_York").hour, 9);
});

test("Invalid time zone rejected", () => {
  assert.throws(() => businessLocalTime(new Date(), "Invalid/Zone"));
});
