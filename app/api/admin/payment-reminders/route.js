import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" }
  });
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function POST(req) {
  const match = /^Bearer ([^\s,]+)$/.exec(
    req.headers.get("authorization") || ""
  );

  if (!match || match[1].length > 8192) {
    return reply({ error: "Authentication required" }, 401);
  }

  try {
    const db = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    const auth = await db.auth.getUser(match[1]);

    if (auth.error || !auth.data?.user) {
      return reply({ error: "Invalid session" }, 401);
    }

    let input;

    try {
      if (!/^application\/json(?:\s*;|$)/i.test(
        req.headers.get("content-type") || ""
      )) throw new Error("Invalid body");

      const reader = req.body.getReader();
      const chunks = [];
      let length = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          length += value.length;
          if (length > 8192) {
            await reader.cancel();
            throw new Error("Body too large");
          }

          chunks.push(Buffer.from(value));
        }
      } finally {
        reader.releaseLock();
      }

      input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return reply({ error: "Invalid request" }, 400);
    }

    if (!input || typeof input !== "object" ||
        Array.isArray(input) ||
        !uuid.test(input.businessId || "")) {
      return reply({ error: "Invalid business" }, 400);
    }

    const params = {
      p_actor_id: auth.data.user.id,
      p_business_id: input.businessId
    };

    let result;

    if (input.action === "get" &&
        Object.keys(input).length === 2) {
      result = await db.rpc(
        "booking_admin_get_payment_reminder", params
      );
    } else if (input.action === "save") {
      const allowed = [
        "action", "businessId", "expectedRevision",
        "enabled", "phone", "lang", "consentSource",
        "consentConfirmed"
      ];

      if (Object.keys(input).length !== allowed.length ||
          !Object.keys(input).every(k => allowed.includes(k)) ||
          typeof input.enabled !== "boolean" ||
          !Number.isInteger(input.expectedRevision) ||
          input.expectedRevision < 0 ||
          input.expectedRevision >= 2147483647 ||
          !["es", "en"].includes(input.lang)) {
        return reply({ error: "Invalid settings" }, 400);
      }

      if (input.enabled && (
        input.consentConfirmed !== true ||
        typeof input.phone !== "string" ||
        !/^\+[1-9]\d{7,14}$/.test(input.phone) ||
        typeof input.consentSource !== "string" ||
        !input.consentSource.trim() ||
        input.consentSource.length > 250
      )) {
        return reply({ error: "Valid contact and consent required" }, 400);
      }

      result = await db.rpc("booking_admin_save_payment_reminder", {
        ...params,
        p_expected_revision: input.expectedRevision,
        p_enabled: input.enabled,
        p_phone: input.enabled ? input.phone : null,
        p_lang: input.lang,
        p_consent_source: input.enabled ? input.consentSource : null
      });
    } else {
      return reply({ error: "Invalid action" }, 400);
    }

    if (result.error) {
      const status = {
        "42501": 403,
        "40001": 409,
        "P0002": 404,
        "22023": 400
      }[result.error.code] || 500;

      return reply({ error: "Reminder settings unavailable" }, status);
    }

    return reply({ data: result.data });

  } catch {
    return reply({ error: "Reminder settings unavailable" }, 500);
  }
}
