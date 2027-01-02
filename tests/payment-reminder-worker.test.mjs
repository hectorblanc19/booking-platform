import test from "node:test";
import assert from "node:assert/strict";
import { runPaymentReminderJob } from "../lib/payment-reminder-worker.mjs";

const id = "00000000-0000-4000-8000-000000000001";
const claimId = "00000000-0000-4000-8000-000000000002";

function fixture(options = {}) {
  const state = { calls: 0, sends: 0, claims: 0, outcomes: [] };

  const config = {
    enabled: true,
    templates: {
      es: "HX" + "a".repeat(32),
      en: "HX" + "b".repeat(32)
    },
    rpc: async (name, params) => {
      state.calls++;

      if (name === "booking_payment_reminder_candidates") {
        return [{ business_id: id }];
      }

      if (name === "booking_claim_payment_reminder") {
        if (options.ineligible || state.claims) return null;

        state.claims++;

        return {
          claim_id: claimId,
          business_id: id,
          business_name: "Test Business",
          amount: 750,
          currency: "DOP",
          due_date: "2027-01-03",
          phone: options.invalidPhone ? "123" : "+12025550100",
          lang: options.lang || "es"
        };
      }

      if (name === "booking_finish_payment_reminder") {
        if (options.failFinish) throw new Error("Test DB failure");

        state.outcomes.push(params.p_status);
        return true;
      }

      throw new Error("Unexpected RPC");
    },
    sendTemplate: async () => {
      state.sends++;

      if (options.failSend) throw new Error("Test transport failure");

      return { sid: "SM" + "a".repeat(32) };
    }
  };

  return { state, config };
}

test("Disabled worker makes no external calls", async () => {
  const { state, config } = fixture();
  await runPaymentReminderJob({ ...config, enabled: false });
  assert.equal(state.calls, 0);
  assert.equal(state.sends, 0);
});

test("Missing templates prevent processing", async () => {
  const { state, config } = fixture();
  await assert.rejects(() => runPaymentReminderJob({
    ...config, templates: {}
  }));
  assert.equal(state.calls, 0);
});

test("Reminder accepted once", async () => {
  const { state, config } = fixture();
  const r = await runPaymentReminderJob(config);
  assert.equal(r.accepted, 1);
  assert.equal(state.sends, 1);
  assert.deepEqual(state.outcomes, ["accepted"]);
});

test("Repeated job does not resend", async () => {
  const { state, config } = fixture();
  await runPaymentReminderJob(config);
  await runPaymentReminderJob(config);
  assert.equal(state.sends, 1);
});

test("Overlapping jobs do not resend", async () => {
  const { state, config } = fixture();
  await Promise.all([
    runPaymentReminderJob(config),
    runPaymentReminderJob(config)
  ]);
  assert.equal(state.sends, 1);
});

test("Ineligible business skipped", async () => {
  const { state, config } = fixture({ ineligible: true });
  await runPaymentReminderJob(config);
  assert.equal(state.sends, 0);
});

test("Invalid phone prevents sending", async () => {
  const { state, config } = fixture({ invalidPhone: true });
  await runPaymentReminderJob(config);
  assert.equal(state.sends, 0);
  assert.deepEqual(state.outcomes, ["skipped"]);
});

test("Uncertain delivery does not retry", async () => {
  const { state, config } = fixture({ failSend: true });
  await runPaymentReminderJob(config);
  await runPaymentReminderJob(config);
  assert.equal(state.sends, 1);
  assert.deepEqual(state.outcomes, ["uncertain"]);
});

test("Logging failure does not cause resend", async () => {
  const { state, config } = fixture({ failFinish: true });
  const r = await runPaymentReminderJob(config);
  await runPaymentReminderJob(config);
  assert.equal(r.errors, 1);
  assert.equal(state.sends, 1);
});
