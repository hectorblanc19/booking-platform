const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");

const file = "app/admin/loyalty/LoyaltyAdminView.jsx";
const moduleStub = { exports: {} };

const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2020
  },
  fileName: file
});

new Function("require", "module", "exports", compiled.outputText)(
  require, moduleStub, moduleStub.exports
);

const View = moduleStub.exports.default;

const businesses = [
  {
    id: "demo-A", name: "Demo Beauty Salon",
    business_type: "Salon", status: "active",
    customers: 24, registered_at: Date.now() - 86400000
  },
  {
    id: "demo-B", name: "Demo Nail Spa",
    business_type: "Spa", status: "suspended",
    customers: 12, registered_at: null
  },
  {
    id: "demo-C", name: "Demo Barbershop",
    status: "active", customers: 8,
    deletion_status: "deactivated"
  }
];

function render(overrides = {}) {
  return renderToStaticMarkup(
    React.createElement(View, {
      businesses,
      events: [{
        id: 1,
        business_name: "Demo Beauty Salon",
        event_type: "customer_registered",
        created_at: Date.now()
      }],
      lang: "en",
      search: "",
      busy: false,
      error: "",
      notice: "",
      moreEvents: false,
      setSearch() {},
      setLang() {},
      refresh() {},
      changeStatus() {},
      ...overrides
    })
  );
}

test("Business list and status controls render", () => {
  const html = render();
  assert.match(html, /Demo Beauty Salon/);
  assert.match(html, /Demo Nail Spa/);
  assert.match(html, />Suspend</);
  assert.match(html, />Reactivate</);
  assert.match(html, /Deletion in progress/);
});

test("Registration activity displayed", () => {
  assert.match(render(), /New customer/);
});

test("Spanish interface displayed", () => {
  const html = render({ lang: "es" });
  assert.match(html, /Suspender/);
  assert.match(html, /Reactivar/);
  assert.match(html, /Nuevo cliente/);
});

test("Search filters businesses", () => {
  const html = render({ search: "Nail" });
  assert.match(html, /Demo Nail Spa/);
  assert.doesNotMatch(html, /Demo Barbershop/);
});

test("Unavailable connection disables status controls", () => {
  const html = render({ error: "unavailable" });
  assert.match(html, /Loyalty connection unavailable/);
  assert.match(html, /disabled=""/);
});

test("Empty and loading states render", () => {
  assert.match(render({ businesses: [] }), /No businesses found/);
  assert.match(render({ businesses: null }), /Loading Loyalty/);
});

test("Controller and existing admin JSX remain valid", () => {
  for (const file of [
    "app/admin/page.jsx",
    "app/admin/loyalty/page.jsx",
    "app/admin/loyalty/LoyaltyAdminView.jsx"
  ]) {
    const ast = ts.createSourceFile(
      file, fs.readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX
    );
    assert.equal(ast.parseDiagnostics.length, 0, file);
  }
});