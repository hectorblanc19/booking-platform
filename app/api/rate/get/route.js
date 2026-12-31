import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function respond(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function GET(req) {
  const params = new URL(req.url).searchParams;
  const id = params.get("id");
  const token = params.get("token");

  if (!id || !uuid.test(id) ||
      (token !== null && !uuid.test(token))) {
    return respond({ error: "Invalid invitation" }, 400);
  }

  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    const { data: a, error } = await supabase
      .from("appointments")
      .select("id,lang,status,rating_sent,rating_submitted,review_token")
      .eq("id", id)
      .maybeSingle();

    if (error) {
      return respond({ error: "Unable to load invitation" }, 500);
    }

    if (!a ||
        a.status !== "completed" ||
        a.rating_sent !== true ||
        (a.review_token ?? null) !== (token?.toLowerCase() ?? null)) {
      return respond({ error: "Invitation not found" }, 404);
    }

    const { data: existing, error: reviewError } = await supabase
      .from("ratings")
      .select("id")
      .eq("appointment_id", a.id)
      .maybeSingle();

    if (reviewError) {
      return respond({ error: "Unable to load invitation" }, 500);
    }

    return respond({
      appointment_id: a.id,
      lang: a.lang === "es" ? "es" : "en",
      rating_submitted: a.rating_submitted === true || Boolean(existing),
    });
  } catch {
    return respond({ error: "Unable to load invitation" }, 500);
  }
}
