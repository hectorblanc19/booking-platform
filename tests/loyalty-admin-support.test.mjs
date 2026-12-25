import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

import {
  createHandler,
  validateAction
} from "../lib/loyalty-admin-bridge.server.mjs";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");

const actorId = "11111111-1111-4111-8111-111111111111";

const env = {
  FLOWPAYDR_BOOKING_LOYALTY_ADMIN: "APPROVED",
  FLOWPAYDR_LOYALTY_ADMIN_BRIDGE_KEY: Buffer.alloc(32,7).toString("hex")
};

const enabled = {
  ...env,
  FLOWPAYDR_BOOKING_LOYALTY_SUPPORT: "APPROVED"
};

const action = {
  action: "support_overview",
  businessId: "demo-A"
};

const fixture = {
  businessId: "demo-A",
  name: "Demo Nail Spa",
  settingsRevision: "a".repeat(64),
  editingEnabled: false,
  authorizationExpiresAt: null,
  businessType: "spa",
  customers: 12,
  branding: {
    logoConfigured: true,
    cardColor: "#123456"
  },
  rewards: {
    program: {
      goal: 5,
      reward_name: "Free service",
      reward_description: "Demo reward"
    },
    multiplePrograms: false,
    rewardFieldsLocked: true
  },
  location: {
    configured: true,
    confirmed: true,
    independentConfirmed: true,
    nearbyEnabled: true
  },
  wallet: {
    activationStatus: "active",
    enabled: true
  }
};

function request(body=action) {
  return new Request("http://localhost/api/admin/loyalty", {
    method: "POST",
    headers: {
      Authorization: "Bearer synthetic-admin",
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
}

const authorized = async () => ({status: 200, actorId});

test("Support action has an independent release lock", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env,
    transport: async () => assert.fail("Locked support request reached server")
  });

  assert.equal((await handler(request())).status, 503);
});

test("Nonadministrator cannot access support settings", async () => {
  const handler = createHandler({
    authenticate: async () => ({status: 403}),
    env: enabled,
    transport: async () => assert.fail("Forbidden request reached server")
  });

  assert.equal((await handler(request())).status, 403);
});

test("Invalid business and forged identity rejected", () => {
  assert.throws(() => validateAction({
    ...action, businessId: "../demo-B"
  }));

  assert.throws(() => validateAction({
    ...action, actorId
  }));
});

test("Authorized overview excludes unexpected private fields", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env: enabled,
    transport: async (url, options) => {
      const body = JSON.parse(options.body.toString());
      assert.equal(body.actorId, actorId);
      assert.equal(body.businessId, "demo-A");

      return Response.json({
        support: {
          ...fixture,
          privateEmail: "private@example.com",
          location: {
            ...fixture.location,
            address: "Private address"
          }
        }
      });
    }
  });

  const response = await handler(request());

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {support: fixture});
});

test("Wrong-business support response rejected", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env: enabled,
    transport: async () => Response.json({
      support: {...fixture, businessId: "demo-B"}
    })
  });

  assert.equal((await handler(request())).status, 503);
});

function loadView(file) {
  const mod = {exports: {}};

  const compiled = ts.transpileModule(
    fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2020
      }
    }
  );

  new Function("require", "module", "exports", compiled.outputText)(
    require, mod, mod.exports
  );

  return mod.exports.default;
}

test("Manage button appears only for active businesses", () => {
  const View = loadView("app/admin/loyalty/LoyaltyAdminView.jsx");

  const html = renderToStaticMarkup(React.createElement(View, {
    lang: "en",
    businesses: [
      {id: "A", name: "Active", status: "active", customers: 1},
      {id: "B", name: "Suspended", status: "suspended", customers: 1},
      {id: "C", name: "Deleting", status: "active", deletion_status: "deactivated"}
    ],
    events: [],
    search: "",
    busy: false,
    error: "",
    manageBusiness() {},
    changeStatus() {}
  }));

  assert.equal((html.match(/>Manage</g)||[]).length, 1);
  assert.match(html, />Suspend</);
  assert.match(html, />Reactivate</);
});

test("Business setup view renders protected settings", () => {
  const View = loadView(
    "app/admin/loyalty/BusinessSupportView.jsx"
  );

  const props = {
    business: {name: "Demo Nail Spa"},
    data: fixture,
    loading: false,
    error: false
  };

  const html = renderToStaticMarkup(
    React.createElement(View, {...props, lang: "en"})
  );

  assert.match(html, /Demo Nail Spa/);
  assert.match(html, /Free service/);
  assert.match(html, /Existing customer rewards are protected/);
  assert.match(html, /Nearby notifications/);

  const spanish = renderToStaticMarkup(
    React.createElement(View, {...props, lang: "es"})
  );

  assert.match(spanish, /Recompensas/);
  assert.match(spanish, /Volver a negocios/);
});

const writable = {
  ...enabled,
  FLOWPAYDR_BOOKING_LOYALTY_SUPPORT_WRITE: "APPROVED"
};

const claimAction = {
  action: "support_claim",
  businessId: "demo-A",
  code: "a".repeat(32)
};

const updateAction = {
  action: "support_update",
  businessId: "demo-A",
  expectedRevision: "b".repeat(64),
  businessType: "spa",
  cardColor: "#abcdef",
  logoUrl: null
};

test("Support editing locked independently of overview", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env: enabled,
    transport: async () => assert.fail("Locked write reached server")
  });

  assert.equal((await handler(request(claimAction))).status, 503);
  assert.equal((await handler(request(updateAction))).status, 503);
});

test("Invalid support update fields rejected", () => {
  assert.throws(() => validateAction({...claimAction, code: "1234"}));
  assert.throws(() => validateAction({...updateAction, cardColor: "red"}));
  assert.throws(() => validateAction({
    ...updateAction, logoUrl: "http://example.com/logo"
  }));
  assert.throws(() => validateAction({
    ...updateAction, reward_goal: 1
  }));
});

test("Support authorization uses verified administrator identity", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env: writable,
    transport: async (url,options) => {
      assert.deepEqual(JSON.parse(options.body.toString()), {
        ...claimAction, actorId
      });

      return Response.json({
        businessId: "demo-A",
        expiresAt: Date.now()+1800000
      });
    }
  });

  assert.equal((await handler(request(claimAction))).status, 200);
});

test("Support update restricted to selected business", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env: writable,
    transport: async (url,options) => {
      assert.deepEqual(JSON.parse(options.body.toString()), {
        ...updateAction, actorId
      });

      return Response.json({
        businessId: "demo-A",
        revision: "c".repeat(64)
      });
    }
  });

  const response = await handler(request(updateAction));

  assert.equal(response.status,200);
  assert.equal((await response.json()).businessId,"demo-A");
});

test("Owner authorization required before editing fields appear", () => {
  const View = loadView("app/admin/loyalty/BusinessSupportView.jsx");

  function render(expiresAt) {
    return renderToStaticMarkup(React.createElement(View, {
      lang: "en",
      business: {name: "Demo Spa"},
      loading: false,
      error: false,
      data: {
        ...fixture,
        editingEnabled: true,
        authorizationExpiresAt: expiresAt
      }
    }));
  }

  assert.match(render(null), /Owner support code/);
  assert.doesNotMatch(render(null), /Save setup changes/);

  assert.match(render(Date.now()+600000), /Save setup changes/);
  assert.match(render(Date.now()+600000), /Business category/);
  assert.match(render(Date.now()+600000), /New HTTPS logo URL/);

  assert.doesNotMatch(render(Date.now()-1000), /Save setup changes/);
});


import { submitSupportLaunch } from "../lib/loyalty-dashboard-handoff.mjs";

const dashboardEnv = {
  ...writable,
  FLOWPAYDR_BOOKING_LOYALTY_DASHBOARD_SUPPORT: "APPROVED"
};

const launchAction = {
  action: "support_dashboard_launch",
  businessId: "demo-A"
};

test("Dashboard launch has an independent release lock", async () => {
  const handler = createHandler({
    authenticate: authorized,
    env: writable,
    transport: async () => assert.fail("Locked launch reached server")
  });

  assert.equal((await handler(request(launchAction))).status, 503);
});

test("Dashboard launch uses verified administrator identity", async () => {
  const result = {
    launchToken: "f".repeat(64),
    expiresAt: Date.now()+60000
  };

  const handler = createHandler({
    authenticate: authorized,
    env: dashboardEnv,
    transport: async (url,options) => {
      assert.deepEqual(JSON.parse(options.body.toString()), {
        ...launchAction, actorId
      });

      return Response.json({...result, privateValue:"excluded"});
    }
  });

  const response = await handler(request(launchAction));

  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"no-store");

  assert.deepEqual(await response.json(), {
    businessId:"demo-A", ...result
  });
});

test("Expired or malformed dashboard tokens rejected", async () => {
  for (const result of [
    {launchToken:"invalid", expiresAt:Date.now()+60000},
    {launchToken:"f".repeat(64), expiresAt:Date.now()-1000}
  ]) {
    const handler = createHandler({
      authenticate: authorized,
      env: dashboardEnv,
      transport: async () => Response.json(result)
    });

    assert.equal((await handler(request(launchAction))).status,503);
  }
});

test("Both platforms must enable dashboard access", async () => {
  for (const config of [writable,dashboardEnv]) {
    const handler = createHandler({
      authenticate: authorized,
      env: config,
      transport: async () => Response.json({
        support:{...fixture,dashboardEnabled:true}
      })
    });

    const response=await handler(request());
    const result=await response.json();

    assert.equal(
      result.support.dashboardEnabled===true,
      config===dashboardEnv
    );
  }
});

test("Dashboard button requires current owner authorization", () => {
  const View=loadView("app/admin/loyalty/BusinessSupportView.jsx");

  function render(expiresAt,enabled=true) {
    return renderToStaticMarkup(React.createElement(View,{
      lang:"en",
      business:{name:"Demo Spa"},
      loading:false,
      error:false,
      data:{
        ...fixture,
        editingEnabled:true,
        dashboardEnabled:enabled,
        authorizationExpiresAt:expiresAt
      }
    }));
  }

  assert.match(render(Date.now()+600000), /Open Business Dashboard/);
  assert.doesNotMatch(render(null), /Open Business Dashboard/);
  assert.doesNotMatch(render(Date.now()-1000), /Open Business Dashboard/);
  assert.doesNotMatch(render(Date.now()+600000,false), /Open Business Dashboard/);
});

test("Browser handoff uses POST without exposing token in URL", () => {
  const now=Date.now();
  const children=[];
  let submitted=false;

  const form={
    appendChild(element){children.push(element)},
    submit(){submitted=true}
  };

  const doc={
    createElement(tag){return tag==="form"?form:{}},
    body:{appendChild(){}}
  };

  const result={
    businessId:"demo-A",
    launchToken:"f".repeat(64),
    expiresAt:now+60000
  };

  submitSupportLaunch(result,"demo-A",doc,now);

  assert.equal(submitted,true);
  assert.equal(form.method,"POST");
  assert.equal(form.action,"https://loyalty.flowpaydr.com/support/start");
  assert.equal(form.target,"_self");
  assert.equal(children[0].type,"hidden");
  assert.equal(children[0].name,"launchToken");
  assert.equal(children[0].value,result.launchToken);

  assert.throws(()=>submitSupportLaunch(result,"demo-B",doc,now));
  assert.throws(()=>submitSupportLaunch(result,"demo-A",doc,now+61000));
});