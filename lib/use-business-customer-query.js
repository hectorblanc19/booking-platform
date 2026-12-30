import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export function useBusinessCustomerQuery(
  businessId, request, enabled = true
) {
  const [result, setResult] = useState(null);
  const [version, setVersion] = useState(0);

  const body = JSON.stringify(request);
  const key = JSON.stringify([businessId, body, version]);

  useEffect(() => {
    if (!enabled || !businessId) return;

    const controller = new AbortController();
    let active = true;

    setResult(null);

    async function load() {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (!active) return;

        if (error || !data?.session?.access_token) {
          throw new Error("Authentication required");
        }

        const response = await fetch(
          "/api/business/appointments?businessId=" +
          encodeURIComponent(businessId),
          {
            method: "POST",
            headers: {
              Authorization: "Bearer " + data.session.access_token,
              "Content-Type": "application/json"
            },
            body,
            signal: controller.signal,
            cache: "no-store"
          }
        );

        if (!response.ok) {
          throw new Error("Customer API error: " + response.status);
        }

        const payload = await response.json();

        if (active) {
          setResult({ key, status: "ready", data: payload });
        }
      } catch (error) {
        if (!active || controller.signal.aborted) return;

        console.error("Customer query failed:", error);

        setResult({ key, status: "error", data: null });
      }
    }

    const timer = setTimeout(load, 200);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [businessId, body, key, enabled]);

  const current = enabled && result?.key === key ? result : null;

  return {
    data: current?.data || null,
    status: current?.status || "loading",
    retry: () => setVersion(value => value + 1)
  };
}
