import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export function useBusinessAppointmentScope(
  businessId, scope, enabled
) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState(null);

  const key = JSON.stringify([businessId, scope, version]);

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

        const params = new URLSearchParams(scope);
        params.set("businessId", businessId);

        const response = await fetch(
          "/api/business/appointments?" + params.toString(),
          {
            headers: {
              Authorization: "Bearer " + data.session.access_token
            },
            cache: "no-store",
            signal: controller.signal
          }
        );

        if (!response.ok) {
          throw new Error("Appointment API error: " + response.status);
        }

        const payload = await response.json();

        if (!Array.isArray(payload.appointments)) {
          throw new Error("Invalid appointment response");
        }

        if (active) {
          setResult({
            key,
            status: "ready",
            appointments: payload.appointments
          });
        }
      } catch (error) {
        if (!active || controller.signal.aborted) return;

        console.error("Appointment scope error:", error);

        setResult({
          key,
          status: "error",
          appointments: []
        });
      }
    }

    load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [businessId, scope, enabled, key]);

  const current =
    enabled && result?.key === key ? result : null;

  return {
    appointments: current?.appointments || [],
    status: current?.status || "loading",
    retry: () => setVersion(value => value + 1)
  };
}
