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
    set_status: ["action", "businessId", "status", "expectedRevision"]
  };

  const keys = Object.keys(input);
  if (typeof input.action !== "string" || !Object.hasOwn(fields, input.action)) throw Error("Invalid action");

  const expected = fields[input.action];

  if (keys.length !== expected.length ||
      !keys.every(key => expected.includes(key))) {
    throw Error("Invalid action parameters");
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