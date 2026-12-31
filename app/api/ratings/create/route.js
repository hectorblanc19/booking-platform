import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req) {
  try {
    const body = await req.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const {
      appointment_id, review_token, rating, review_text
    } = body;

    if (
      typeof appointment_id !== "string" ||
      !uuid.test(appointment_id) ||
      (review_token != null &&
        (typeof review_token !== "string" || !uuid.test(review_token))) ||
      !Number.isInteger(rating) ||
      rating < 1 || rating > 5 ||
      (review_text != null &&
        (typeof review_text !== "string" || review_text.length > 2000))
    ) {
      return NextResponse.json({ error: "Invalid review" }, { status: 400 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    const { data, error } = await supabase.rpc(
      "booking_submit_invited_review",
      {
        p_appointment: appointment_id,
        p_token: review_token ?? null,
        p_rating: rating,
        p_review: review_text ?? null,
      }
    );

    if (error || !data) {
      return NextResponse.json({ error: "Unable to save review" }, { status: 500 });
    }

    if (data.success) {
      return NextResponse.json({ success: true });
    }

    const status = data.code === "ALREADY_RATED" ? 409 :
      data.code === "INVALID_INVITATION" ? 404 :
      data.code === "INVALID_REVIEW" ? 400 : 500;

    return NextResponse.json(data, { status });
  } catch {
    return NextResponse.json({ error: "Unable to save review" }, { status: 500 });
  }
}
