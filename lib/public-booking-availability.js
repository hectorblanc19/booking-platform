export async function getPublicBusySlots(kind, professionalId, date) {
  try {
    const response = await fetch("/api/booking/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, professionalId, date }),
      cache: "no-store"
    });

    const result = await response.json();

    if (!response.ok || !result.success ||
        !Array.isArray(result.appointments)) {
      throw new Error(result.error || "Availability unavailable");
    }

    return { data: result.appointments, error: null };
  } catch (error) {
    return { data: null, error };
  }
}
