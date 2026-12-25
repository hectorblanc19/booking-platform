import { createHash, createHmac, randomBytes } from "node:crypto";

const PATH = "/api/internal/admin/loyalty/v1";
const URL = "https://loyalty.flowpaydr.com" + PATH;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function reply(status, data) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export function validateAction(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw Error("Invalid action");
  }

  const fields = {
    list: ["action"],
    events: ["action", "afterId", "limit"],
    set_status: ["action", "businessId", "status", "expectedRevision"],
    support_overview: ["action", "businessId"],
    support_claim: ["action", "businessId", "code"],
    support_dashboard_launch: ["action", "businessId"],
    support_update: [
      "action", "businessId", "expectedRevision",
      "businessType", "cardColor", "logoUrl"
    ]
  };

  const keys = Object.keys(input);
  if (typeof input.action !== "string" || !Object.hasOwn(fields, input.action)) throw Error("Invalid action");

  const expected = fields[input.action];

  if (keys.length !== expected.length ||
      !keys.every(key => expected.includes(key))) {
    throw Error("Invalid action parameters");
  }

  if (input.action.startsWith("support_") &&
      (typeof input.businessId !== "string" ||
       !/^[a-zA-Z0-9_-]{1,100}$/.test(input.businessId))) {
    throw Error("Invalid support business");
  }

  if (input.action === "support_claim" &&
      (typeof input.code !== "string" ||
       !/^[a-f0-9]{32}$/.test(input.code))) {
    throw Error("Invalid support code");
  }

  if (input.action === "support_update") {
    if (typeof input.expectedRevision !== "string" ||
        !/^[a-f0-9]{64}$/.test(input.expectedRevision) ||
        typeof input.businessType !== "string" ||
        input.businessType.trim().length > 100 ||
        !(input.cardColor === null ||
          typeof input.cardColor === "string" &&
          /^#[a-f0-9]{6}$/i.test(input.cardColor))) {
      throw Error("Invalid support settings");
    }

    if (input.logoUrl !== null) {
      if (typeof input.logoUrl !== "string" || input.logoUrl.length > 2048)
        throw Error("Invalid logo URL");

      const url = new URL(input.logoUrl);

      if (url.protocol !== "https:" || url.username || url.password)
        throw Error("Invalid logo URL");
    }
  }

  if (input.action === "events" &&
      (!Number.isSafeInteger(input.afterId) || input.afterId < 0 ||
       !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100)) {
    throw Error("Invalid registration cursor");
  }

  if (input.action === "set_status" &&
      (typeof input.businessId !== "string" ||
       !/^[a-zA-Z0-9_-]{1,100}$/.test(input.businessId) ||
       !["active", "suspended"].includes(input.status) ||
       !Number.isSafeInteger(input.expectedRevision) ||
       input.expectedRevision < 0)) {
    throw Error("Invalid business status");
  }

  return input;
}

export function signAction(input, actorId, key) {
  validateAction(input);

  if (!UUID.test(actorId) || !/^[a-f0-9]{64}$/.test(key)) {
    throw Error("Invalid bridge identity");
  }

  const body = Buffer.from(JSON.stringify({ ...input, actorId }));
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(16).toString("hex");
  const digest = createHash("sha256").update(body).digest("hex");

  const signature = createHmac("sha256", Buffer.from(key, "hex"))
    .update(["v1", "POST", PATH, timestamp, nonce, digest].join("\n"))
    .digest("hex");

  return {
    body,
    headers: {
      "Content-Type": "application/json",
      "Content-Length": String(body.length),
      "X-FlowPayDR-Timestamp": timestamp,
      "X-FlowPayDR-Nonce": nonce,
      "X-FlowPayDR-Signature": signature
    }
  };
}

async function readJson(request, limit) {
  if (!request.body) throw Error("Missing body");

  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      size += value.length;

      if (size > limit) {
        await reader.cancel();
        throw Error("Body too large");
      }

      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function supportResponse(data, businessId, dashboardEnabled = false) {
  const s = data?.support;
  const optionalText = value => value === null || typeof value === "string";
  const boolean = value => typeof value === "boolean";

  if (!s || s.businessId !== businessId ||
      !/^[a-f0-9]{64}$/.test(s.settingsRevision) ||
      !boolean(s.editingEnabled) ||
      (s.dashboardEnabled !== undefined && !boolean(s.dashboardEnabled)) ||
      !(s.authorizationExpiresAt === null ||
        Number.isSafeInteger(s.authorizationExpiresAt)) ||
      typeof s.name !== "string" ||
      !optionalText(s.businessType) ||
      !Number.isSafeInteger(s.customers) || s.customers < 0 ||
      !boolean(s.branding?.logoConfigured) ||
      !(s.branding.cardColor === null ||
        /^#[a-f0-9]{6}$/i.test(s.branding.cardColor)) ||
      !boolean(s.rewards?.multiplePrograms) ||
      !boolean(s.rewards?.rewardFieldsLocked) ||
      !boolean(s.location?.configured) ||
      !boolean(s.location?.confirmed) ||
      !boolean(s.location?.independentConfirmed) ||
      !boolean(s.location?.nearbyEnabled) ||
      !boolean(s.wallet?.enabled) ||
      !optionalText(s.wallet.activationStatus)) {
    throw Error("Unexpected support response");
  }

  const program = s.rewards.program;

  if (program !== null &&
      (!program ||
       !Number.isSafeInteger(program.goal) ||
       !optionalText(program.reward_name) ||
       !optionalText(program.reward_description))) {
    throw Error("Invalid support program");
  }

  return {
    support: {
      businessId: s.businessId,
      settingsRevision: s.settingsRevision,
      editingEnabled: s.editingEnabled,
      ...(dashboardEnabled && s.dashboardEnabled === true
        ? { dashboardEnabled: true } : {}),
      authorizationExpiresAt: s.authorizationExpiresAt,
      name: s.name,
      businessType: s.businessType,
      customers: s.customers,
      branding: {
        logoConfigured: s.branding.logoConfigured,
        cardColor: s.branding.cardColor
      },
      rewards: {
        program: program ? {
          goal: program.goal,
          reward_name: program.reward_name,
          reward_description: program.reward_description
        } : null,
        multiplePrograms: s.rewards.multiplePrograms,
        rewardFieldsLocked: s.rewards.rewardFieldsLocked
      },
      location: {
        configured: s.location.configured,
        confirmed: s.location.confirmed,
        independentConfirmed: s.location.independentConfirmed,
        nearbyEnabled: s.location.nearbyEnabled
      },
      wallet: {
        activationStatus: s.wallet.activationStatus,
        enabled: s.wallet.enabled
      }
    }
  };
}

export function createHandler({
  authenticate,
  env = process.env,
  transport = fetch
}) {
  return async function handler(request) {
    const key = env.FLOWPAYDR_LOYALTY_ADMIN_BRIDGE_KEY;

    if (env.FLOWPAYDR_BOOKING_LOYALTY_ADMIN !== "APPROVED" ||
        typeof key !== "string" ||
        !/^[a-f0-9]{64}$/.test(key)) {
      return reply(503, { error: "Loyalty connection disabled" });
    }

    const authorization = request.headers.get("authorization") || "";
    const match = /^Bearer ([^\s,]+)$/.exec(authorization);

    if (!match || match[1].length > 8192) {
      return reply(401, { error: "Authentication required" });
    }

    try {
      const auth = await authenticate(match[1]);

      if (auth.status !== 200) {
        const status = [401, 403, 503].includes(auth.status)
          ? auth.status : 503;

        return reply(status, { error: "Administrator authorization unavailable" });
      }

      if (!UUID.test(auth.actorId)) {
        return reply(403, { error: "Invalid administrator identity" });
      }

      let input;

      try {
        if (!/^application\/json(?:\s*;|$)/i.test(
          request.headers.get("content-type") || ""
        )) throw Error("Invalid content type");

        input = validateAction(await readJson(request, 4096));
      } catch {
        return reply(400, { error: "Invalid administrator request" });
      }

      if (input.action.startsWith("support_") &&
          env.FLOWPAYDR_BOOKING_LOYALTY_SUPPORT !== "APPROVED") {
        return reply(503, { error: "Support access disabled" });
      }

      if (["support_claim", "support_update", "support_dashboard_launch"].includes(input.action) &&
          env.FLOWPAYDR_BOOKING_LOYALTY_SUPPORT_WRITE !== "APPROVED") {
        return reply(503, { error: "Support write access disabled" });
      }

      if (input.action === "support_dashboard_launch" &&
          env.FLOWPAYDR_BOOKING_LOYALTY_DASHBOARD_SUPPORT !== "APPROVED") {
        return reply(503, { error: "Dashboard support disabled" });
      }

      const signed = signAction(input, auth.actorId, key);

      const upstream = await transport(URL, {
        method: "POST",
        ...signed,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(12000)
      });

      if (upstream.status === 409) {
        return reply(409, {
          error: "Business status changed or operations are still processing"
        });
      }

      if (!upstream.ok) {
        return reply(502, { error: "Loyalty service unavailable" });
      }

      const data = await readJson(upstream, 4 * 1024 * 1024);

      if (input.action === "support_overview") {
        return reply(200, supportResponse(
          data, input.businessId,
          env.FLOWPAYDR_BOOKING_LOYALTY_DASHBOARD_SUPPORT === "APPROVED" &&
          env.FLOWPAYDR_BOOKING_LOYALTY_SUPPORT_WRITE === "APPROVED"
        ));
      }

      if (input.action === "support_claim") {
        if (data?.businessId !== input.businessId ||
            !Number.isSafeInteger(data.expiresAt))
          throw Error("Invalid support authorization response");

        return reply(200, {
          businessId: data.businessId, expiresAt: data.expiresAt
        });
      }

      if (input.action === "support_dashboard_launch") {
        const now = Date.now();

        if (typeof data?.launchToken !== "string" ||
            !/^[a-f0-9]{64}$/.test(data.launchToken) ||
            !Number.isSafeInteger(data.expiresAt) ||
            data.expiresAt <= now ||
            data.expiresAt > now + 65000) {
          throw Error("Invalid dashboard launch response");
        }

        return reply(200, {
          businessId: input.businessId,
          launchToken: data.launchToken,
          expiresAt: data.expiresAt
        });
      }

      if (input.action === "support_update") {
        if (data?.businessId !== input.businessId ||
            !/^[a-f0-9]{64}$/.test(data.revision))
          throw Error("Invalid support update response");

        return reply(200, {
          businessId: data.businessId, revision: data.revision
        });
      }

      if (input.action === "list" && !Array.isArray(data.businesses) ||
          input.action === "events" && !Array.isArray(data.events) ||
          input.action === "set_status" &&
            (data.businessId !== input.businessId || data.status !== input.status)) {
        throw Error("Unexpected Loyalty response");
      }

      return reply(200, data);

    } catch {
      return reply(503, { error: "Loyalty connection unavailable" });
    }
  };
}