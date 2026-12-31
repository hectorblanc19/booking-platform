import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { loadAppointmentPages } from "@/lib/business-appointments-pagination.mjs";

export async function GET(req) {
  const businessId = new URL(req.url).searchParams.get("businessId");

  if (!businessId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(businessId)) {
    return NextResponse.json({ error: "Invalid business" }, { status: 400 });
  }

  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    const { data: profile, error: profileError } = await supabase
      .from("business_profile_settings")
      .select("published")
      .eq("business_id", businessId)
      .maybeSingle();

    if (profileError) {
      return NextResponse.json({ error: "Unable to load reviews" }, { status: 500 });
    }

    if (!profile || profile.published !== true) {
      return NextResponse.json({ error: "Profile not available" }, { status: 404 });
    }

    const { data, error } = await loadAppointmentPages(() => supabase
      .from("ratings")
      .select("id,rating,review_text,created_at,appointments(business_id,status)")
      .eq("business_id", businessId)
      .gte("rating", 1)
      .lte("rating", 5));

    if (error) {
      return NextResponse.json({ error: "Unable to load reviews" }, { status: 500 });
    }

    const reviews = (data || []).map(r => {
      const a = Array.isArray(r.appointments)
        ? r.appointments[0] : r.appointments;

      return {
        id: r.id,
        rating: r.rating,
        review_text: r.review_text,
        created_at: r.created_at,
        verified: a?.business_id === businessId && a?.status === "completed",
      };
    });

    return NextResponse.json({ reviews });
  } catch {
    return NextResponse.json({ error: "Unable to load reviews" }, { status: 500 });
  }
}
