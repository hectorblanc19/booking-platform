import test from "node:test";
import assert from "node:assert/strict";

import {
  createBillingHandler,createBillingStore
} from "../lib/loyalty-billing-api.server.mjs";

const actorId="11111111-1111-4111-8111-111111111111";
const requestId="22222222-2222-4222-8222-222222222222";

const env={
  FLOWPAYDR_BOOKING_LOYALTY_BILLING:"APPROVED",
  FLOWPAYDR_BOOKING_LOYALTY_BILLING_WRITE:"APPROVED"
};

const live=[
  {id:"a",name:"Test A",status:"active"},
  {id:"b",name:"Test B",status:"suspended"},
  {id:"d",name:"Deleting",status:"active",deletion_status:"pending"}
];

const account={
  business_id:"b",business_name:"Test B",
  mode:"monthly",monthly_fee_cents:75000,
  next_due_date:"2027-01-02",
  last_payment_date:"2026-12-02",revision:2
};

const save={
  action:"save",businessId:"b",mode:"monthly",
  monthlyFee:"750",trialStartDate:null,
  trialEndDate:null,expectedRevision:2
};

const record={
  action:"record",businessId:"b",expectedRevision:2,
  requestId,amount:"750.25",paymentDate:"2027-01-02",
  paymentMethod:"bank_transfer",reference:" ABC ",note:null
};

function request(body,token="token") {
  return new Request("http://localhost/api/admin/loyalty-billing",{
    method:"POST",
    headers:{
      "content-type":"application/json",
      ...(token?{authorization:"Bearer "+token}:{})
    },
    body:JSON.stringify(body)
  });
}

function setup(overrides={}) {
  const calls=[];

  const handler=createBillingHandler({
    env,
    now:()=>new Date("2027-01-02T15:00:00Z"),
    authenticate:async()=>({status:200,actorId}),
    listBusinesses:async()=>{
      calls.push(["list"]);
      return live;
    },
    getStore:()=>({
      dashboard:async()=>({
        accounts:[
          account,
          {...account,business_id:"old",business_name:"Removed"}
        ],
        collectedThisMonthCents:75025
      }),
      save:async p=>calls.push(["save",p]),
      record:async p=>calls.push(["record",p]),
      accountExists:async id=>id==="old",
      history:async(id,offset)=>{
        calls.push(["history",id,offset]);
        return {payments:[],hasMore:false};
      }
    }),
    ...overrides
  });

  return {handler,calls};
}

test("Default lock and missing authentication",async()=>{
  const a=setup({env:{}});
  assert.equal((await a.handler(request({action:"list"}))).status,503);

  const b=setup();
  assert.equal((await b.handler(request({action:"list"},""))).status,401);

  assert.deepEqual(a.calls,[]);
  assert.deepEqual(b.calls,[]);
});

test("Nonadministrator and forged identity denied",async()=>{
  const a=setup({authenticate:async()=>({status:403})});

  assert.equal((await a.handler(request({action:"list"}))).status,403);

  const b=setup();

  assert.equal(
    (await b.handler(request({...save,actorId:"attacker"}))).status,400
  );

  assert.deepEqual(a.calls,[]);
  assert.deepEqual(b.calls,[]);
});

test("Live list, unconfigured accounts, archived history and read-only lock",async()=>{
  const {handler,calls}=setup({
    env:{FLOWPAYDR_BOOKING_LOYALTY_BILLING:"APPROVED"}
  });

  const res=await handler(request({action:"list"}));

  assert.equal(res.status,200);
  assert.equal(res.headers.get("cache-control"),"no-store");

  const data=await res.json();

  assert.equal(
    data.businesses.find(b=>b.businessId==="a").billingStatus,
    "unconfigured"
  );

  assert.equal(
    data.businesses.find(b=>b.businessId==="b").billingStatus,
    "paid"
  );

  assert.equal(
    data.businesses.find(b=>b.businessId==="old").accessStatus,
    "archived"
  );

  assert.equal(data.collectedThisMonthCents,75025);
  assert.equal(data.writeEnabled,false);

  assert.equal((await handler(request(save))).status,503);
  assert.deepEqual(calls,[["list"]]);
});

test("Only valid selected businesses can be billed",async()=>{
  const {handler,calls}=setup();

  for(const businessId of ["unknown","d","old"]) {
    assert.equal(
      (await handler(request({...record,businessId}))).status,404
    );
  }

  assert.equal(calls.some(c=>c[0]==="record"),false);

  assert.equal((await handler(request(save))).status,200);

  assert.deepEqual(calls.at(-1),["save",{
    p_business_id:"b",
    p_business_name:"Test B",
    p_expected_revision:2,
    p_mode:"monthly",
    p_monthly_fee_cents:75000,
    p_trial_start_date:null,
    p_trial_end_date:null,
    p_actor_id:actorId
  }]);
});

test("Payment uses verified identity and exact cents",async()=>{
  const {handler,calls}=setup();

  assert.equal((await handler(request(record))).status,200);

  assert.deepEqual(calls.at(-1),["record",{
    p_business_id:"b",p_request_id:requestId,
    p_expected_revision:2,p_amount_cents:75025,
    p_payment_date:"2027-01-02",p_payment_method:"bank_transfer",
    p_reference:"ABC",p_note:null,p_actor_id:actorId
  }]);
});

test("Invalid amounts, future date, trial and oversized requests rejected",async()=>{
  const {handler,calls}=setup();

  for(const invalid of [
    {...record,amount:"750.001"},
    {...record,paymentDate:"2027-01-03"},
    {...record,requestId:"bad"},
    {...record,note:"a".repeat(9000)},
    {...save,trialStartDate:"2027-01-03",trialEndDate:"2027-01-02"},
    {...save,mode:"complimentary"},
    {action:"suspend",businessId:"b"}
  ]) {
    assert.equal((await handler(request(invalid))).status,400);
  }

  assert.deepEqual(calls,[]);
});

test("History remains business scoped",async()=>{
  const {handler,calls}=setup();

  assert.equal(
    (await handler(request({
      action:"history",businessId:"unknown",offset:0
    }))).status,404
  );

  assert.equal(
    (await handler(request({
      action:"history",businessId:"old",offset:50
    }))).status,200
  );

  assert.deepEqual(calls.at(-1),["history","old",50]);
});

test("Duplicate database errors do not leak details",async()=>{
  const store=createBillingStore({
    rpc:async()=>({
      error:{code:"23505",message:"private database detail"}
    })
  });

  const {handler}=setup({getStore:()=>store});

  const res=await handler(request(record));

  assert.equal(res.status,409);
  assert.equal((await res.json()).error,
    "Billing changed or duplicate payment");
});

test("Unavailable business list blocks writes",async()=>{
  const {handler}=setup({
    listBusinesses:async()=>{
      throw Error("private transport error");
    },
    getStore:()=>assert.fail("Store reached")
  });

  assert.equal((await handler(request(record))).status,503);
});
