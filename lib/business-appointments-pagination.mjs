function compareText(a, b) {
  if (a === b) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a < b ? -1 : 1;
}

export async function loadBusinessAppointments(admin, businessId) {
  const pageSize = 500;
  const appointments = [];
  let cursor = null;

  while (true) {
    let query = admin
      .from("appointments")
      .select("*")
      .eq("business_id", businessId)
      .order("id", { ascending: true })
      .limit(pageSize);

    if (cursor !== null) {
      query = query.gt("id", cursor);
    }

    const { data, error } = await query;

    if (error) return { data: null, error };

    if (!data?.length) break;

    const nextCursor = data[data.length - 1].id;

    if (
      typeof nextCursor !== "string" ||
      (cursor !== null && nextCursor <= cursor)
    ) {
      throw new Error("Appointment pagination did not advance");
    }

    appointments.push(...data);
    cursor = nextCursor;
  }

  appointments.sort((a, b) =>
    compareText(a.date, b.date) ||
    compareText(a.time, b.time) ||
    compareText(a.id, b.id)
  );

  return { data: appointments, error: null };
}
