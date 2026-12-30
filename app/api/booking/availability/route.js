import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { loadAppointmentPages } from "@/lib/business-appointments-pagination.mjs";

function json(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" }
  });
}

export async function POST(request) {
  try {
    const { kind, professionalId, date } = await request.json();

    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!["provider", "barber"].includes(kind) ||
        typeof professionalId !== "string" ||
        !uuid.test(professionalId) ||
        typeof date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return json({ success: false, error: "Invalid availability request" }, 400);
    }

    const parsed = new Date(date + "T00:00:00Z");

    if (Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== date) {
      return json({ success: false, error: "Invalid date" }, 400);
    }

    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false } }
    );

    const table = kind === "provider" ? "providers" : "barbers";
    const column = kind === "provider" ? "provider_id" : "barber_id";

    const { data: professional, error: lookupError } = await admin
      .from(table)
      .select("id")
      .eq("id", professionalId)
      .maybeSingle();

    if (lookupError) throw lookupError;

    if (!professional) {
      return json({ success: false, error: "Professional unavailable" }, 404);
    }

    const { data, error } = await loadAppointmentPages(() => admin
      .from("appointments")
      .select("id, time, duration")
      .eq(column, professionalId)
      .eq("date", date)
      .eq("status", "confirmed"));

    if (error) throw error;

    return json({
      success: true,
      appointments: data.map(row => ({
        time: row.time,
        duration: row.duration,
        status: "confirmed"
      }))
    });
  } catch (error) {
    console.error("Public availability failed:", error);
    return json({
      success: false,
      error: "Could not verify availability"
    }, 500);
  }
}
