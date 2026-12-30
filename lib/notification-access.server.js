import "server-only";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export function isInternalNotificationRequest(req) {
  const expected =
    process.env.BOOKING_INTERNAL_NOTIFICATION_SECRET ||
    process.env.CRON_SECRET;

  const received = req.headers.get("x-flowpay-internal");

  if (!expected || !received) return false;

  const a = Buffer.from(expected);
  const b = Buffer.from(received);

  return a.length === b.length && timingSafeEqual(a, b);
}

export function isLocalNotificationTest() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

  return !url ||
    process.env.NODE_ENV !== "production" ||
    ["localhost", "127.0.0.1", "[::1]"].includes(
      new URL(url).hostname
    );
}

export async function verifyAppointmentNotificationAccess(
  req,
  appointmentId,
  expectedStatus
) {
  try {
    const authorization = req.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) return false;
    if (typeof appointmentId !== "string" || !appointmentId) return false;

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !anonKey || !serviceKey) return false;

    const options = {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    };

    const auth = createClient(url, anonKey, options);
    const admin = createClient(url, serviceKey, options);

    const { data: { user }, error: authError } =
      await auth.auth.getUser(authorization.slice(7));

    if (authError || !user) return false;

    const { data: appointment, error } = await admin
      .from("appointments")
      .select("id,business_id,status")
      .eq("id", appointmentId)
      .maybeSingle();

    if (
      error ||
      !appointment ||
      appointment.status !== expectedStatus
    ) return false;

    const { data: administrator, error: adminError } =
      await admin
        .from("admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();

    if (adminError) return false;
    if (administrator) return true;

    if (!appointment.business_id) return false;

    const { data: business, error: businessError } =
      await admin
        .from("businesses")
        .select("owner_id,is_blocked")
        .eq("id", appointment.business_id)
        .maybeSingle();

    return !businessError &&
      Boolean(business) &&
      business.owner_id === user.id &&
      business.is_blocked !== true;

  } catch {
    return false;
  }
}
