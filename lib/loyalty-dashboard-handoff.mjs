
export function submitSupportLaunch(
  result, businessId, doc = document, now = Date.now()
) {
  if (result?.businessId !== businessId ||
      typeof result.launchToken !== "string" ||
      !/^[a-f0-9]{64}$/.test(result.launchToken) ||
      !Number.isSafeInteger(result.expiresAt) ||
      result.expiresAt <= now ||
      result.expiresAt > now + 65000) {
    throw Error("Invalid dashboard launch");
  }

  const form = doc.createElement("form");
  form.method = "POST";
  form.action = "https://loyalty.flowpaydr.com/support/start";
  form.target = "_self";
  form.enctype = "application/x-www-form-urlencoded";

  const token = doc.createElement("input");
  token.type = "hidden";
  token.name = "launchToken";
  token.value = result.launchToken;

  form.appendChild(token);
  doc.body.appendChild(form);

  try {
    form.submit();
  } catch (error) {
    form.remove();
    throw error;
  }
}
