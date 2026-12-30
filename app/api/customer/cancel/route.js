import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendVerifiedAppointmentNotification } from "@/lib/verified-appointment-notifications.server";

export const dynamic = "force-dynamic";

function json(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" }
  });
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const secret =
      typeof body?.secret === "string" ? body.secret.trim() : "";

    if (!secret || secret.length > 200) {
      return json({ success: false, error: "Invalid appointment link." }, 400);
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !key) {
      return json({ success: false, error: "Server configuration error." }, 500);
    }

    const admin = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });

    const { data: appointment, error } = await admin
      .from("appointments")
      .select("id,business_id,date,time,status,secret_link")
      .eq("secret_link", secret)
      .maybeSingle();

    if (error) {
      return json({ success: false, error: "Appointment lookup failed." }, 500);
    }

    if (!appointment) {
      return json({ success: false, error: "Appointment not found." }, 404);
    }

    if (appointment.status === "cancelled") {
      return json({ success: true, alreadyCancelled: true });
    }

    if (appointment.status !== "confirmed") {
      return json({ success: false, error: "Appointment cannot be cancelled." }, 409);
    }

    if (!appointment.business_id) {
      return json({ success: false, error: "Business timezone unavailable." }, 409);
    }

    const { data: business, error: businessError } = await admin
      .from("businesses")
      .select("timezone")
      .eq("id", appointment.business_id)
      .maybeSingle();

    if (businessError || !business?.timezone) {
      return json({ success: false, error: "Business timezone unavailable." }, 500);
    }

    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: business.timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date());

    const now = Object.fromEntries(
      parts.map(part => [part.type, part.value])
    );

    const currentDate = `${now.year}-${now.month}-${now.day}`;
    const currentTime = `${now.hour}:${now.minute}:${now.second}`;

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(appointment.date) ||
      !/^\d{2}:\d{2}:\d{2}/.test(appointment.time)
    ) {
      return json({ success: false, error: "Invalid appointment schedule." }, 409);
    }

    if (
      appointment.date < currentDate ||
      (
        appointment.date === currentDate &&
        appointment.time.slice(0, 8) <= currentTime
      )
    ) {
      return json({ success: false, error: "Appointment has already passed." }, 409);
    }

    const { data: updated, error: updateError } = await admin
      .from("appointments")
      .update({ status: "cancelled" })
      .eq("id", appointment.id)
      .eq("secret_link", secret)
      .eq("status", "confirmed")
      .eq("business_id", appointment.business_id)
      .eq("date", appointment.date)
      .eq("time", appointment.time)
      .select("id")
      .maybeSingle();

    if (updateError || !updated) {
      return json({ success: false, error: "Appointment changed. Please refresh." }, 409);
    }

    const local = ["127.0.0.1", "localhost", "[::1]"]
      .includes(new URL(url).hostname);

    if (!local) {
      try {
        const result = await sendVerifiedAppointmentNotification({
          appointmentId: updated.id,
          notificationType: "cancelled"
        });

        if (!result?.success) {
          console.error("Cancellation notification unsuccessful.");
        }
      } catch {
        console.error("Cancellation notification unsuccessful.");
      }
    }

    return json({ success: true });

  } catch {
    return json({ success: false, error: "Unexpected server error." }, 500);
  }
}
