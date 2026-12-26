import test from 'node:test';
import assert from 'node:assert/strict';

import {
  billingDate,
  billingToday,
  nextMonthlyDue,
  amountInCents,
  billingStatus
} from '../lib/loyalty-billing-rules.mjs';

const account = {
  mode:'monthly',
  monthly_fee_cents:75000
};

const today = '2027-01-02';

test('New businesses are not overdue or billed',()=>{
  assert.equal(
    billingStatus(null,today),'unconfigured'
  );
  assert.equal(
    billingStatus(account,today),'never_paid'
  );
  assert.equal(
    billingStatus({mode:'complimentary'},today),
    'complimentary'
  );
});

test('Trial dates and expiration',()=>{
  const a={
    ...account,
    trial_start_date:'2027-01-01',
    trial_end_date:'2027-01-07'
  };

  for(const [date,expected] of [
    ['2026-12-31','trial_scheduled'],
    ['2027-01-01','trial'],
    ['2027-01-07','trial'],
    ['2027-01-08','trial_expired']
  ]){
    assert.equal(billingStatus(a,date),expected);
  }
});

test('Price changes preserve paid subscription dates',()=>{
  const a={...account,next_due_date:today};

  assert.equal(billingStatus(a,today),'paid');

  assert.equal(
    billingStatus({...a,monthly_fee_cents:100000},today),
    'paid'
  );

  assert.equal(
    billingStatus(a,'2027-01-03'),'overdue'
  );
});

test('Monthly renewals handle month-end and leap years',()=>{
  for(const [date,expected] of [
    ['2026-12-02','2027-01-02'],
    ['2027-01-31','2027-02-28'],
    ['2028-01-31','2028-02-29'],
    ['2027-12-31','2028-01-31']
  ]){
    assert.equal(nextMonthlyDue(date),expected);
  }
});

test('Dominican timezone and exact payment amounts',()=>{
  assert.equal(
    billingToday(new Date('2027-01-02T03:59:59Z')),
    '2027-01-01'
  );

  assert.equal(
    billingToday(new Date('2027-01-02T04:00:00Z')),
    '2027-01-02'
  );

  assert.equal(amountInCents('750.25'),75025);

  for(const value of [
    '0','-1','1.001','1e3','NaN','',null
  ]){
    assert.throws(()=>amountInCents(value));
  }

  for(const value of [
    '2027-02-29','2027-02-30','Jan 2',null
  ]){
    assert.throws(()=>billingDate(value));
  }
});
