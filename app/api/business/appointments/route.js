import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { loadBusinessAppointments, parseAppointmentScope } from "@/lib/business-appointments-pagination.mjs";

export async function GET(req) {
  try {
    const authHeader = req.headers.get("authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const token = authHeader.slice(7).trim();

    if (!token) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const businessId = new URL(req.url).searchParams.get("businessId");

    if (!businessId) {
      return NextResponse.json(
        { error: "Missing businessId" },
        { status: 400 }
      );
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !anonKey || !serviceKey) {
      console.error("Missing Supabase configuration");
      return NextResponse.json(
        { error: "Server configuration error" },
        { status: 500 }
      );
    }

    const authClient = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: { user }, error: authError } =
      await authClient.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const admin = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: business, error: businessError } = await admin
      .from("businesses")
      .select("id, owner_id, is_blocked")
      .eq("id", businessId)
      .maybeSingle();

    if (businessError) {
      console.error("Business lookup failed:", businessError);
      return NextResponse.json(
        { error: "Unable to verify business access" },
        { status: 500 }
      );
    }

    if (!business) {
      return NextResponse.json(
        { error: "Forbidden" },
        { status: 403 }
      );
    }

    const { data: adminRecord, error: adminError } = await admin
      .from("admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (adminError) {
      console.error("Admin verification failed:", adminError);
      return NextResponse.json(
        { error: "Unable to verify administrator access" },
        { status: 500 }
      );
    }

    const isAdmin = Boolean(adminRecord);
    const isActiveOwner =
      business.owner_id === user.id && business.is_blocked !== true;

    if (!isAdmin && !isActiveOwner) {
      return NextResponse.json(
        { error: "Forbidden" },
        { status: 403 }
      );
    }

    if (req.method === "POST") {
      let body;

      try {
        body = await req.json();
      } catch {
        return NextResponse.json(
          { error: "Invalid request" },
          { status: 400 }
        );
      }

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json(
          { error: "Invalid request" },
          { status: 400 }
        );
      }

      const page = body.page ?? 1;

      if (!Number.isInteger(page) || page < 1 || page > 2147483647) {
        return NextResponse.json(
          { error: "Invalid page" },
          { status: 400 }
        );
      }

      let result;

      if (body.mode === "customers") {
        const search = body.search ?? "";

        if (typeof search !== "string" || search.length > 512) {
          return NextResponse.json(
            { error: "Invalid customer search" },
            { status: 400 }
          );
        }

        result = await admin.rpc("booking_customer_directory", {
          p_business: businessId,
          p_search: search,
          p_page: page
        });

      } else if (body.mode === "appointment-groups") {
        let dateScope;
        let monthScope;

        try {
          dateScope = body.date
            ? parseAppointmentScope(
                new URLSearchParams({ date: body.date })
              )
            : {};

          monthScope = body.month
            ? parseAppointmentScope(
                new URLSearchParams({ month: body.month })
              )
            : {};
        } catch {
          return NextResponse.json(
            { error: "Invalid appointment date filters" },
            { status: 400 }
          );
        }

        const uuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        const professional = body.professional ?? null;
        const pages = body.pages ?? {};

        if (
          typeof body.legacy !== "boolean" ||
          (
            professional !== null &&
            (
              typeof professional !== "string" ||
              !uuid.test(professional)
            )
          ) ||
          typeof pages !== "object" ||
          pages === null ||
          Array.isArray(pages) ||
          !Object.entries(pages).every(([key, value]) =>
            (key === "null" || uuid.test(key)) &&
            Number.isInteger(value) &&
            value >= 0 &&
            value <= 2147483647
          )
        ) {
          return NextResponse.json(
            { error: "Invalid appointment page filters" },
            { status: 400 }
          );
        }

        result = await admin.rpc(
          "booking_business_appointment_groups",
          {
            p_business: businessId,
            p_legacy: body.legacy,
            p_professional: professional,
            p_date: dateScope.date || null,
            p_month: monthScope.monthStart || null,
            p_pages: pages
          }
        );

      } else if (body.mode === "customer-history") {
        const key = body.customerKey;

        if (
          typeof key !== "string" ||
          key.length > 2048 ||
          !/^(phone|email|appointment):.+$/.test(key)
        ) {
          return NextResponse.json(
            { error: "Invalid customer identifier" },
            { status: 400 }
          );
        }

        result = await admin.rpc(
          "booking_business_customer_history",
          {
            p_business: businessId,
            p_customer_key: key,
            p_page: page
          }
        );

      } else {
        return NextResponse.json(
          { error: "Unsupported request mode" },
          { status: 400 }
        );
      }

      if (
        result.error ||
        !result.data ||
        !Number.isSafeInteger(result.data.total) ||
        result.data.total < 0 ||
        !Array.isArray(
          body.mode === "customers"
            ? result.data.customers
            : body.mode === "appointment-groups"
              ? result.data.groups
              : result.data.appointments
        )
      ) {
        console.error("Customer data lookup failed:", result.error?.code);

        return NextResponse.json(
          { error: "Unable to load customer data" },
          { status: 500 }
        );
      }

      if (
        body.mode === "appointment-groups" &&
        !Array.isArray(result.data.months)
      ) {
        return NextResponse.json(
          { error: "Invalid appointment group response" },
          { status: 500 }
        );
      }

      return NextResponse.json(result.data, {
        headers: { "Cache-Control": "private, no-store" }
      });
    }

    let scope;

    try {
      scope = parseAppointmentScope(new URL(req.url).searchParams);
    } catch {
      return NextResponse.json(
        { error: "Invalid appointment date or month" },
        { status: 400 }
      );
    }

    const { data: appointments, error: appointmentsError } =
      await loadBusinessAppointments(admin, businessId, scope);

    if (appointmentsError) {
      console.error("Appointment lookup failed:", appointmentsError);
      return NextResponse.json(
        { error: "Unable to load appointments" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      appointments: appointments || [],
    });
  } catch (error) {
    console.error("Business appointments API error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  return GET(req);
}
