import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { POST as createBooking } from "@/app/api/book/route";

function fail(error, status) {
  return NextResponse.json({ success: false, error }, { status });
}

export async function POST(req) {
  try {
    const header = req.headers.get("authorization") || "";

    if (!header.startsWith("Bearer ") || !header.slice(7).trim()) {
      return fail("Unauthorized", 401);
    }

    const token = header.slice(7).trim();
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !anonKey || !serviceKey) {
      return fail("Server configuration error", 500);
    }

    const options = {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    };

    const auth = createClient(url, anonKey, options);

    const { data: { user }, error: authError } =
      await auth.auth.getUser(token);

    if (authError || !user) {
      return fail("Unauthorized", 401);
    }

    const body = await req.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return fail("Invalid request", 400);
    }

    const {
      businessId, serviceId, providerId,
      customerName, customerPhone, customerEmail,
      date, time, lang
    } = body;

    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (
      ![businessId, serviceId, providerId].every(
        id => typeof id === "string" && uuid.test(id)
      ) ||
      typeof customerName !== "string" ||
      !customerName.trim() ||
      typeof customerPhone !== "string" ||
      !customerPhone.replace(/\D/g, "") ||
      typeof date !== "string" ||
      typeof time !== "string" ||
      (customerEmail != null && typeof customerEmail !== "string")
    ) {
      return fail("Invalid appointment details", 400);
    }

    const admin = createClient(url, serviceKey, options);

    const { data: business, error: businessError } = await admin
      .from("businesses")
      .select("id, owner_id, is_blocked")
      .eq("id", businessId)
      .maybeSingle();

    if (businessError) {
      return fail("Unable to verify business", 500);
    }

    if (!business || business.is_blocked === true) {
      return fail("Forbidden", 403);
    }

    if (business.owner_id !== user.id) {
      const { data: administrator, error } = await admin
        .from("admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) return fail("Access verification failed", 500);
      if (!administrator) return fail("Forbidden", 403);
    }

    const bookingResponse = await createBooking({
      json: async () => ({
        business_id: businessId,
        provider_id: providerId,
        service_id: serviceId,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        customer_email: customerEmail?.trim() || null,
        date,
        time,
        lang: lang === "en" ? "en" : "es",
        booking_request_id: randomUUID(),
      }),
    });

    if (!bookingResponse.ok) {
      return bookingResponse;
    }

    return NextResponse.json({ success: true });

  } catch {
    return fail("Unable to create manual appointment", 500);
  }
}
