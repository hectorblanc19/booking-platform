import { buildPaymentReminderDelivery } from "./payment-reminder-delivery.mjs";

export async function runPaymentReminderJob({
  enabled = false,
  rpc,
  sendTemplate,
  templates,
  now = () => new Date()
} = {}) {
  const result = {
    enabled: enabled === true,
    candidates: 0,
    claimed: 0,
    accepted: 0,
    uncertain: 0,
    skipped: 0,
    errors: 0
  };

  if (!result.enabled) return result;

  const hx = /^HX[0-9a-fA-F]{32}$/;

  if (!hx.test(templates?.es || "") ||
      !hx.test(templates?.en || "") ||
      templates.es === templates.en ||
      typeof rpc !== "function" ||
      typeof sendTemplate !== "function") {
    throw new Error("Reminder configuration incomplete");
  }

  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  let after = null;

  async function finish(id, status, sid = null) {
    try {
      const saved = await rpc("booking_finish_payment_reminder", {
        p_claim_id: id,
        p_status: status,
        p_message_sid: sid
      });

      if (saved !== true) result.errors++;
    } catch {
      result.errors++;
    }
  }

  while (true) {
    const page = await rpc("booking_payment_reminder_candidates", {
      p_after: after
    });

    if (!Array.isArray(page) || page.length > 100) {
      throw new Error("Invalid candidate page");
    }

    let previous = after;

    for (const row of page) {
      const id = row?.business_id;

      if (!uuid.test(id || "") || (previous && id <= previous)) {
        throw new Error("Invalid candidate ordering");
      }

      previous = id;
    }

    for (const row of page) {
      result.candidates++;

      let claim;

      try {
        claim = await rpc("booking_claim_payment_reminder", {
          p_business_id: row.business_id,
          p_now: now().toISOString()
        });
      } catch {
        result.errors++;
        continue;
      }

      if (!claim) continue;

      if (claim.business_id !== row.business_id ||
          !uuid.test(claim.claim_id || "")) {
        result.errors++;
        continue;
      }

      result.claimed++;

      let delivery;

      try {
        delivery = buildPaymentReminderDelivery(claim, templates);
      } catch {
        result.skipped++;
        await finish(claim.claim_id, "skipped");
        continue;
      }

      try {
        const message = await sendTemplate(
          delivery.to,
          delivery.contentSid,
          delivery.variables
        );

        if (!/^(SM|MM)[0-9a-fA-F]{32}$/.test(message?.sid || "")) {
          throw new Error("Uncertain delivery");
        }

        result.accepted++;
        await finish(claim.claim_id, "accepted", message.sid);
      } catch {
        result.uncertain++;
        await finish(claim.claim_id, "uncertain");
      }
    }

    if (page.length < 100) break;

    after = previous;
  }

  return result;
}
