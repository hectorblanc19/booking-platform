
import {
  isInternalNotificationRequest,
  isLocalNotificationTest,
  verifyAppointmentNotificationAccess
} from "@/lib/notification-access.server";
import { loadAppointmentPages } from "@/lib/business-appointments-pagination.mjs";
import { NextResponse } from "next/server";
import webpush from "web-push";
import { createClient } from "@supabase/supabase-js";

export async function POST(req) {
  if (!isInternalNotificationRequest(req)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  if (isLocalNotificationTest()) {
    return NextResponse.json({ success: true, skipped: true });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  const body = await req.json();
  const { role, barber_id, secret_link, title, message } = body;

  if (!role || (!barber_id && !secret_link)) {
    return NextResponse.json(
      { error: "Missing role or user identifier" },
      { status: 400 }
    );
  }

  // Identify user
  const userId = role === "business" ? barber_id : secret_link;

  // Get push token
  const { data: tokens, error } = await loadAppointmentPages(() => supabase
    .from("push_tokens")
    .select("*")
    .eq("user_id", userId));

  if (error) {
    console.error("Push token retrieval failed:", error);
    return NextResponse.json(
      { error: "Could not retrieve push tokens" },
      { status: 500 }
    );
  }

  if (!tokens || tokens.length === 0) {
    return NextResponse.json({ error: "No push token found" }, { status: 404 });
  }

  // Configure VAPID
  webpush.setVapidDetails(
    "mailto:admin@flowpaydr.com",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );

  // Send notification with cleanup
for (const token of tokens) {
  try {
    await webpush.sendNotification(
      token.subscription,
      JSON.stringify({ title, message })
    );
  } catch (err) {
    console.error("Push send error:", err);

    // ⭐ DELETE EXPIRED / REVOKED TOKENS
    if (err.statusCode === 410 || err.statusCode === 404) {
      await supabase
        .from("push_tokens")
        .delete()
        .eq("id", token.id);

      console.log("Deleted expired push token:", token.id);
    }

    // ⭐ SKIP THROTTLED TOKENS (429)
    if (err.statusCode === 429) {
      console.log("Push throttled, skipping retry.");
    }
  }
}

  return NextResponse.json({ success: true });
}
