import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { runPaymentReminderJob } from "@/lib/payment-reminder-worker.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(req) {
  const secret = process.env.BOOKING_PAYMENT_REMINDER_CRON_SECRET;

  if (!secret || secret.length < 32) return false;

  const expected = Buffer.from("Bearer " + secret);
  const received = Buffer.from(req.headers.get("authorization") || "");

  return expected.length === received.length &&
    timingSafeEqual(expected, received);
}

export async function POST(req) {
  if (!authorized(req)) {
    return NextResponse.json(
      { error: "Unauthorized" }, { status: 401 }
    );
  }

  const enabled =
    process.env.BOOKING_PAYMENT_REMINDERS_ENABLED === "true" &&
    process.env.VERCEL === "1" &&
    process.env.VERCEL_ENV === "production";

  if (!enabled) {
    return NextResponse.json({
      enabled: false,
      message: "Payment reminders disabled"
    });
  }

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

    if (!url || new URL(url).protocol !== "https:") {
      throw new Error("Production database required");
    }

    const supabase = createClient(
      url,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    const { sendWhatsAppTemplate } =
      await import("@/utils/twilio/twilio");

    const result = await runPaymentReminderJob({
      enabled: true,
      templates: {
        es: process.env.BOOKING_PAYMENT_REMINDER_TEMPLATE_ES,
        en: process.env.BOOKING_PAYMENT_REMINDER_TEMPLATE_EN
      },
      rpc: async (name, params) => {
        const { data, error } = await supabase.rpc(name, params);

        if (error) throw new Error("Reminder database operation failed");

        return data;
      },
      sendTemplate: sendWhatsAppTemplate
    });

    return NextResponse.json(result);

  } catch {
    return NextResponse.json(
      { error: "Payment reminder job failed" },
      { status: 500 }
    );
  }
}
