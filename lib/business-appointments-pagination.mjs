function compareText(a, b) {
  if (a === b) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a < b ? -1 : 1;
}

export function parseAppointmentScope(params) {
  const date = params.get("date");
  const month = params.get("month");

  if (
    params.getAll("date").length > 1 ||
    params.getAll("month").length > 1 ||
    (date !== null && month !== null)
  ) {
    throw new Error("Invalid appointment date scope");
  }

  if (date !== null) {
    if (!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(date)) {
      throw new Error("Invalid appointment date");
    }

    const value = new Date(date + "T00:00:00Z");

    if (
      Number.isNaN(value.getTime()) ||
      value.toISOString().slice(0, 10) !== date
    ) {
      throw new Error("Invalid appointment date");
    }

    return { date };
  }

  if (month !== null) {
    if (!/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(month)) {
      throw new Error("Invalid appointment month");
    }

    const [year, number] = month.split("-").map(Number);
    const days = new Date(Date.UTC(year, number, 0)).getUTCDate();

    return {
      monthStart: month + "-01",
      monthEnd: month + "-" + String(days).padStart(2, "0")
    };
  }

  return {};
}

export async function loadAppointmentPages(buildQuery, descending = false) {
  const pageSize = 500;
  const appointments = [];
  let cursor = null;

  try {
    while (true) {
      let query = buildQuery()
        .order("id", { ascending: true })
        .limit(pageSize);

      if (cursor !== null) {
        query = query.gt("id", cursor);
      }

      const { data, error } = await query;

      if (error) return { data: null, error };

      if (!Array.isArray(data)) {
        throw new Error("Invalid appointment page");
      }

      if (!data.length) break;

      for (const appointment of data) {
        if (
          typeof appointment.id !== "string" ||
          (cursor !== null && appointment.id <= cursor)
        ) {
          throw new Error("Appointment pagination did not advance");
        }

        appointments.push(appointment);
        cursor = appointment.id;
      }
    }

    const direction = descending ? -1 : 1;

    appointments.sort((a, b) =>
      direction * compareText(a.date, b.date) ||
      direction * compareText(a.time, b.time) ||
      compareText(a.id, b.id)
    );

    return { data: appointments, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

export async function loadBusinessAppointments(admin, businessId, scope = {}) {
  return loadAppointmentPages(() => {
    let query = admin
      .from("appointments")
      .select("*")
      .eq("business_id", businessId);

    if (scope.date) {
      query = query.eq("date", scope.date);
    }

    if (scope.monthStart && scope.monthEnd) {
      query = query
        .gte("date", scope.monthStart)
        .lte("date", scope.monthEnd);
    }

    return query;
  });
}
