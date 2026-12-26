const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const React=require("react");
const ts=require("typescript");
const {renderToStaticMarkup}=require("react-dom/server");

const file="app/admin/payments/loyalty/LoyaltyBillingView.jsx";

const stub={exports:{}};

const compiled=ts.transpileModule(
  fs.readFileSync(file,"utf8"),
  {
    compilerOptions:{
      module:ts.ModuleKind.CommonJS,
      jsx:ts.JsxEmit.ReactJSX,
      target:ts.ScriptTarget.ES2020
    },
    fileName:file
  }
);

new Function("require","module","exports",compiled.outputText)(
  require,stub,stub.exports
);

const View=stub.exports.default;

const businesses=[
  {
    businessId:"a",name:"Demo Salon",
    accessStatus:"active",billingStatus:"unconfigured",revision:0
  },
  {
    businessId:"b",name:"Demo Spa",
    accessStatus:"active",billingStatus:"paid",
    mode:"monthly",monthlyFeeCents:75000,
    nextDueDate:"2027-02-02",revision:2
  },
  {
    businessId:"old",name:"Archived Demo",
    accessStatus:"archived",billingStatus:"overdue",
    mode:"monthly",monthlyFeeCents:50000,revision:2
  }
];

const data={
  businesses,
  collectedThisMonthCents:75000,
  today:"2027-01-20",
  writeEnabled:true
};

function render(overrides={}) {
  return renderToStaticMarkup(
    React.createElement(View,{
      data,
      lang:"en",
      setLang(){},
      setSearch(){},
      refresh(){},
      editBilling(){},
      recordPayment(){},
      openHistory(){},
      changeField(){},
      closeModal(){},
      submit(){},
      moreHistory(){},
      ...overrides
    })
  );
}

test("Loyalty payment dashboard and summary render",()=>{
  const html=render();

  assert.match(html,/Loyalty Payments/);
  assert.match(html,/Demo Salon/);
  assert.match(html,/Not configured/);
  assert.match(html,/Collected This Month/);
  assert.ok(html.includes("RD$750"));
  assert.ok(html.includes('href="/admin/payments"'));
});

test("Only configured current accounts can record payments",()=>{
  const html=render();

  assert.equal((html.match(/>Record Payment</g)||[]).length,1);
  assert.equal((html.match(/>Edit Billing</g)||[]).length,2);

  assert.match(html,/Archived business/);
});

test("Independent read-only lock hides billing mutations",()=>{
  const html=render({data:{...data,writeEnabled:false}});

  assert.doesNotMatch(html,/>Record Payment</);
  assert.doesNotMatch(html,/>Edit Billing</);
  assert.match(html,/>History</);
});

test("Spanish interface and search render",()=>{
  const html=render({lang:"es",search:"Spa"});

  assert.match(html,/Pagos de Fidelidad/);
  assert.match(html,/Registrar pago/);
  assert.match(html,/Demo Spa/);
  assert.doesNotMatch(html,/Demo Salon/);
});

test("Archived businesses excluded from active billing totals",()=>{
  const summary=stub.exports.summarizeBilling(businesses);

  assert.equal(summary.businesses,2);
  assert.equal(summary.paid,1);
  assert.equal(summary.pending,1);
  assert.equal(summary.attention,0);
});

test("Unavailable connection does not show false zero balances",()=>{
  const html=render({data:null,error:"unavailable"});

  assert.match(html,/Billing information unavailable/);
  assert.doesNotMatch(html,/Collected This Month/);
  assert.doesNotMatch(html,/Record Payment/);
});

test("All payment page JSX is valid",()=>{
  for(const path of [
    "app/admin/payments/page.jsx",
    "app/admin/payments/loyalty/page.jsx",
    file
  ]){
    const ast=ts.createSourceFile(
      path,fs.readFileSync(path,"utf8"),
      ts.ScriptTarget.Latest,true,ts.ScriptKind.JSX
    );

    assert.equal(ast.parseDiagnostics.length,0,path);
  }
});
