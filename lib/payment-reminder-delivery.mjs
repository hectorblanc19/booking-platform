export function buildPaymentReminderDelivery(claim, templates) {
  if (!claim || !["es", "en"].includes(claim.lang)) {
    throw new Error("Invalid reminder language");
  }

  const validSid = value => /^HX[0-9a-fA-F]{32}$/.test(value || "");

  if (!validSid(templates?.es) ||
      !validSid(templates?.en) ||
      templates.es === templates.en) {
    throw new Error("Separate billing templates required");
  }

  const name = String(claim.business_name || "")
    .replace(/\s+/g, " ").trim();

  const amount = Number(claim.amount);

  if (!name || name.length > 160 ||
      !Number.isFinite(amount) || amount <= 0 ||
      claim.currency !== "DOP" ||
      !/^\+[1-9]\d{7,14}$/.test(claim.phone || "")) {
    throw new Error("Invalid billing reminder details");
  }

  const date = new Date(claim.due_date + "T00:00:00Z");

  if (!Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== claim.due_date) {
    throw new Error("Invalid due date");
  }

  const money = "RD$" + amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  const formattedDate = new Intl.DateTimeFormat(
    claim.lang === "es" ? "es-DO" : "en-US",
    {
      timeZone: "UTC",
      year: "numeric",
      month: "long",
      day: "numeric"
    }
  ).format(date);

  return {
    to: claim.phone,
    contentSid: templates[claim.lang],
    variables: {
      "1": name,
      "2": money,
      "3": formattedDate
    }
  };
}
