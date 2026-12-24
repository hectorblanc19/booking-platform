import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";

import {
  createHandler,
  signAction,
  validateAction
} from "../lib/loyalty-admin-bridge.server.mjs";

const key = Buffer.alloc(32, 7).toString("hex");
const actorId = "11111111-1111-4111-8111-111111111111";

const env = {
  FLOWPAYDR_BOOKING_LOYALTY_ADMIN: "APPROVED",
  FLOWPAYDR_LOYALTY_ADMIN_BRIDGE_KEY: key
};

function request(body, token = "synthetic-admin-token") {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;

  return new Request("http://localhost/api/admin/loyalty", {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
}

const authorized = async () => ({ status: 200, actorId });

const forbiddenTransport = async () => {
  assert.fail("Unauthorized request reached Loyalty");
};

test("Connection locked by default", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env: {},
    transport: forbiddenTransport
  });

  assert.equal((await handler(request({ action: "list" }))).status, 503);
});

test("Missing authentication rejected", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env,
    transport: forbiddenTransport
  });

  assert.equal((await handler(request({ action: "list" }, ""))).status, 401);
});

test("Nonadministrator rejected", async () => {
  const handler = createHandler({
    authenticate: async () => ({ status: 403 }),
    env,
    transport: forbiddenTransport
  });

  assert.equal((await handler(request({ action: "list" }))).status, 403);
});

test("Forged actor identity and unexpected actions rejected", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env,
    transport: forbiddenTransport
  });

  for (const body of [
    { action: "delete" },
    { action: ["list"] },
    { action: "list", actorId: "attacker" },
    { action: "events", afterId: 0, limit: 500 },
    { action: "set_status", status: "suspended" }
  ]) {
    assert.equal((await handler(request(body))).status, 400);
  }
});

test("Authorized requests use signed server identity", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env,
    transport: async (url, options) => {
      assert.equal(url,
        "https://loyalty.flowpaydr.com/api/internal/admin/loyalty/v1");
      assert.equal(options.redirect, "error");
      assert.equal(options.cache, "no-store");

      const headers = new Headers(options.headers);
      assert.equal(headers.has("authorization"), false);

      const body = JSON.parse(options.body.toString());
      assert.equal(body.actorId, actorId);
      assert.equal(body.action, "list");

      const digest = createHash("sha256")
        .update(options.body).digest("hex");

      const expected = createHmac("sha256", Buffer.from(key, "hex"))
        .update([
          "v1", "POST", "/api/internal/admin/loyalty/v1",
          headers.get("x-flowpaydr-timestamp"),
          headers.get("x-flowpaydr-nonce"), digest
        ].join("\n"))
        .digest("hex");

      assert.equal(headers.get("x-flowpaydr-signature"), expected);

      return Response.json({ businesses: [] });
    }
  });

  const response = await handler(request({ action: "list" }));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { businesses: [] });
});

test("Every request gets a fresh nonce", () => {
  const first = signAction({ action: "list" }, actorId, key);
  const second = signAction({ action: "list" }, actorId, key);

  assert.notEqual(
    first.headers["X-FlowPayDR-Nonce"],
    second.headers["X-FlowPayDR-Nonce"]
  );
});

test("Business status conflict returned safely", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env,
    transport: async () => Response.json(
      { error: "Unresolved operations" }, { status: 409 }
    )
  });

  const response = await handler(request({
    action: "set_status",
    businessId: "test-business",
    status: "suspended",
    expectedRevision: 0
  }));

  assert.equal(response.status, 409);
});

test("Oversized requests rejected", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env,
    transport: forbiddenTransport
  });

  const response = await handler(request({
    action: "list",
    extra: "x".repeat(5000)
  }));

  assert.equal(response.status, 400);
});