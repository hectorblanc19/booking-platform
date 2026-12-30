import test from "node:test";
import assert from "node:assert/strict";

import {
  parseAppointmentScope,
  loadBusinessAppointments
} from "../lib/business-appointments-pagination.mjs";

const rows = Array.from({ length: 10050 }, (_, i) => ({
  id: String(i + 1).padStart(8, "0"),
  business_id: "business-A",
  date:
    i < 1200 ? "2026-12-31" :
    i < 6000 ? "2026-12-15" :
    "2027-01-01",
  time: "10:00",
  status: "confirmed"
}));

rows.push({
  id: "99999999",
  business_id: "business-B",
  date: "2026-12-31",
  time: "10:00",
  status: "confirmed"
});

function mockDatabase() {
  return {
    from(table) {
      assert.equal(table, "appointments");

      let result = [...rows];
      let pageSize = 1000;

      const query = {
        select() {
          return query;
        },

        eq(key, value) {
          result = result.filter(row => row[key] === value);
          return query;
        },

        gt(key, value) {
          result = result.filter(row => row[key] > value);
          return query;
        },

        gte(key, value) {
          result = result.filter(row => row[key] >= value);
          return query;
        },

        lte(key, value) {
          result = result.filter(row => row[key] <= value);
          return query;
        },

        order(key) {
          result.sort((a, b) =>
            a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0
          );
          return query;
        },

        limit(value) {
          pageSize = Math.min(value, 1000);
          return query;
        },

        then(resolve, reject) {
          return Promise.resolve({
            data: result.slice(0, pageSize),
            error: null
          }).then(resolve, reject);
        }
      };

      return query;
    }
  };
}

function scope(value) {
  return parseAppointmentScope(new URLSearchParams(value));
}

test("Full history supports 10050 appointments without duplicates", async () => {
  const result = await loadBusinessAppointments(
    mockDatabase(), "business-A"
  );

  assert.equal(result.error, null);
  assert.equal(result.data.length, 10050);
  assert.equal(new Set(result.data.map(a => a.id)).size, 10050);
  assert.ok(result.data.every(a => a.business_id === "business-A"));

  assert.equal(result.data[0].date, "2026-12-15");
  assert.equal(result.data.at(-1).date, "2027-01-01");
});

test("Monthly retrieval returns all 6000 December appointments", async () => {
  const result = await loadBusinessAppointments(
    mockDatabase(),
    "business-A",
    scope("month=2026-12")
  );

  assert.equal(result.data.length, 6000);
  assert.ok(result.data.every(a => a.date.startsWith("2026-12")));
  assert.equal(new Set(result.data.map(a => a.id)).size, 6000);
});

test("December 31 returns all 1200 appointments", async () => {
  const result = await loadBusinessAppointments(
    mockDatabase(),
    "business-A",
    scope("date=2026-12-31")
  );

  assert.equal(result.data.length, 1200);
  assert.ok(result.data.every(a => a.date === "2026-12-31"));
  assert.ok(result.data.every(a => a.business_id === "business-A"));
});

test("January appointments remain accessible", async () => {
  const result = await loadBusinessAppointments(
    mockDatabase(),
    "business-A",
    scope("month=2027-01")
  );

  assert.equal(result.data.length, 4050);
});

test("Business isolation remains protected", async () => {
  const result = await loadBusinessAppointments(
    mockDatabase(),
    "business-B",
    scope("month=2026-12")
  );

  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].business_id, "business-B");
});

test("Empty months return no appointments", async () => {
  const result = await loadBusinessAppointments(
    mockDatabase(),
    "business-A",
    scope("month=2026-11")
  );

  assert.deepEqual(result.data, []);
});

test("Calendar handles leap years correctly", () => {
  assert.equal(scope("month=2028-02").monthEnd, "2028-02-29");
  assert.equal(scope("month=2027-02").monthEnd, "2027-02-28");
  assert.equal(scope("month=2026-12").monthEnd, "2026-12-31");
});

test("Invalid date filters are rejected", () => {
  for (const invalid of [
    "date=2026-02-30",
    "date=2026-13-01",
    "date=2026-12-32",
    "month=2026-13",
    "month=2026-00",
    "month=",
    "date=",
    "date=2026-12-31&month=2026-12",
    "month=2026-12&month=2027-01"
  ]) {
    assert.throws(() => scope(invalid));
  }
});
