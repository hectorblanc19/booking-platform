import test from "node:test";
import assert from "node:assert/strict";

import {
  billingDraft,paymentDraft,projectedDue,requestForModal
} from "../lib/loyalty-billing-client.mjs";

const b={
  businessId:"test",
  revision:2,
  mode:"monthly",
  monthlyFeeCents:75000,
  lastPaymentDate:"2027-01-02",
  nextDueDate:"2027-02-02"
};

const today="2027-01-20";
const id="22222222-2222-4222-8222-222222222222";

test("New account has no automatically assigned price",()=>{
  const draft=billingDraft({businessId:"new",revision:0});
  assert.equal(draft.form.monthlyFee,"");
  assert.throws(()=>requestForModal(draft,today));
});

test("Early payment preview matches renewal rule",()=>{
  const draft=paymentDraft(b,today,id);
  assert.equal(projectedDue(draft,today),"2027-03-02");

  const body=requestForModal(draft,today);
  assert.equal(body.amount,"750");
  assert.equal(body.businessId,b.businessId);
});

test("Uncertain payment retry retains exact original request",()=>{
  const draft=paymentDraft(b,today,id);
  const original=requestForModal(draft,today);

  const retry=requestForModal({
    ...draft,
    retryBody:original,
    form:{...draft.form,amount:"999"}
  },today);

  assert.equal(retry,original);
  assert.equal(retry.requestId,id);
  assert.equal(retry.amount,"750");
});

test("Complimentary billing has no fee or trial",()=>{
  const draft=billingDraft(b);
  draft.form.mode="complimentary";

  const body=requestForModal(draft,today);

  assert.equal(body.monthlyFee,null);
  assert.equal(body.trialStartDate,null);
  assert.equal(body.trialEndDate,null);
});

test("Incomplete trial and invalid payment dates rejected",()=>{
  const draft=billingDraft(b);

  draft.form.trialEndDate="2027-02-01";

  assert.throws(()=>requestForModal(draft,today));

  const payment=paymentDraft(b,today,id);

  payment.form.paymentDate="2027-01-21";
  assert.throws(()=>requestForModal(payment,today));

  payment.form.paymentDate="2027-01-01";
  assert.throws(()=>requestForModal(payment,today));
});
