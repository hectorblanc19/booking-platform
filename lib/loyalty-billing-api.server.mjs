import {
  billingDate, billingToday, billingStatus, amountInCents
} from "./loyalty-billing-rules.mjs";

const ID = /^[a-zA-Z0-9_-]{1,100}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const methods = ["bank_transfer","cash","card","other"];

function error(status, message) {
  return Object.assign(Error(message), {status});
}

function reply(status, body) {
  return Response.json(body, {
    status,
    headers:{
      "Cache-Control":"no-store",
      "X-Content-Type-Options":"nosniff"
    }
  });
}

async function readInput(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(
      request.headers.get("content-type") || ""
    ) || !request.body)
    throw Error("Invalid body");

  const reader = request.body.getReader();
  let size = 0;
  const chunks = [];

  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;

      size += value.length;

      if (size > 8192) {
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

function cleanText(value,max) {
  if (value === null) return null;

  if (typeof value !== "string" || value.length > max)
    throw Error("Invalid text");

  return value.trim() || null;
}

export function validateBillingInput(input,today) {
  const fields = {
    list:["action"],
    history:["action","businessId","offset"],
    save:[
      "action","businessId","expectedRevision","mode",
      "monthlyFee","trialStartDate","trialEndDate"
    ],
    record:[
      "action","businessId","expectedRevision","requestId",
      "amount","paymentDate","paymentMethod","reference","note"
    ]
  };

  if (!input || typeof input !== "object" || Array.isArray(input) ||
      typeof input.action !== "string" ||
      !Object.hasOwn(fields,input.action) ||
      Object.keys(input).length !== fields[input.action].length ||
      !Object.keys(input).every(k=>fields[input.action].includes(k)))
    throw Error("Invalid action");

  if (input.action === "list") return input;

  if (typeof input.businessId !== "string" || !ID.test(input.businessId))
    throw Error("Invalid business");

  if (input.action === "history") {
    if (!Number.isSafeInteger(input.offset) ||
        input.offset < 0 || input.offset > 100000)
      throw Error("Invalid offset");

    return input;
  }

  if (!Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 0 ||
      input.expectedRevision >= 2147483647)
    throw Error("Invalid revision");

  if (input.action === "save") {

    if (input.mode === "complimentary") {

      if (input.monthlyFee !== null ||
          input.trialStartDate !== null ||
          input.trialEndDate !== null)
        throw Error("Invalid complimentary account");

      return {...input,monthlyFeeCents:null};
    }

    if (input.mode !== "monthly")
      throw Error("Invalid billing mode");

    if (input.trialStartDate !== null || input.trialEndDate !== null) {
      if (billingDate(input.trialStartDate) >
          billingDate(input.trialEndDate))
        throw Error("Invalid trial");
    }

    return {
      ...input,
      monthlyFeeCents:amountInCents(input.monthlyFee)
    };
  }

  if (input.expectedRevision < 1 ||
      typeof input.requestId !== "string" ||
      !UUID.test(input.requestId) ||
      !methods.includes(input.paymentMethod) ||
      billingDate(input.paymentDate) > today)
    throw Error("Invalid payment");

  return {
    ...input,
    amountCents:amountInCents(input.amount),
    reference:cleanText(input.reference,150),
    note:cleanText(input.note,500)
  };
}

function businessMap(rows) {
  if (!Array.isArray(rows))
    throw Error("Invalid business list");

  const result = new Map();

  for (const b of rows) {
    if (typeof b?.id !== "string" || !ID.test(b.id) ||
        typeof b.name !== "string" ||
        !b.name.trim() || b.name.length > 250 ||
        !["active","suspended"].includes(b.status) ||
        result.has(b.id))
      throw Error("Invalid business list");

    result.set(b.id,{
      id:b.id,
      name:b.name.trim(),
      accessStatus:b.deletion_status?"deleting":b.status
    });
  }

  return result;
}

function rowFor(b,account,today) {
  return {
    businessId:b.id,
    name:b.name,
    accessStatus:b.accessStatus,
    billingStatus:billingStatus(account,today),
    mode:account?.mode ?? null,
    monthlyFeeCents:account?.monthly_fee_cents ?? null,
    trialStartDate:account?.trial_start_date ?? null,
    trialEndDate:account?.trial_end_date ?? null,
    lastPaymentDate:account?.last_payment_date ?? null,
    nextDueDate:account?.next_due_date ?? null,
    revision:account?.revision ?? 0
  };
}

export function createBillingHandler({
  authenticate,
  listBusinesses,
  getStore,
  env=process.env,
  now=()=>new Date()
}) {
  return async function handler(request) {

    if (env.FLOWPAYDR_BOOKING_LOYALTY_BILLING !== "APPROVED")
      return reply(503,{error:"Billing unavailable"});

    const match = /^Bearer ([^\s,]+)$/.exec(
      request.headers.get("authorization") || ""
    );

    if (!match || match[1].length > 8192)
      return reply(401,{error:"Authentication required"});

    try {

      const auth = await authenticate(match[1]);

      if (auth?.status !== 200)
        return reply(
          [401,403,503].includes(auth?.status)?auth.status:503,
          {error:"Administrator authorization unavailable"}
        );

      if (typeof auth.actorId !== "string" || !UUID.test(auth.actorId))
        return reply(403,{error:"Administrator required"});

      const today = billingToday(now());
      let input;

      try {
        input = validateBillingInput(await readInput(request),today);
      } catch {
        return reply(400,{error:"Invalid billing request"});
      }

      if (["save","record"].includes(input.action) &&
          env.FLOWPAYDR_BOOKING_LOYALTY_BILLING_WRITE !== "APPROVED")
        return reply(503,{error:"Billing changes disabled"});

      const live = businessMap(await listBusinesses(auth,match[1]));
      const store = getStore(auth);

      if (input.action === "list") {

        const {
          accounts,collectedThisMonthCents
        } = await store.dashboard(today);

        const byId = new Map(accounts.map(a=>[a.business_id,a]));

        const businesses = [...live.values()].map(
          b=>rowFor(b,byId.get(b.id),today)
        );

        for (const a of accounts) {
          if (!live.has(a.business_id)) {
            businesses.push(rowFor({
              id:a.business_id,
              name:a.business_name,
              accessStatus:"archived"
            },a,today));
          }
        }

        return reply(200,{
          businesses,
          collectedThisMonthCents,
          today,
          writeEnabled:
            env.FLOWPAYDR_BOOKING_LOYALTY_BILLING_WRITE==="APPROVED"
        });
      }

      const b = live.get(input.businessId);

      if (input.action === "history") {

        if (!b && !await store.accountExists(input.businessId))
          return reply(404,{error:"Business unavailable"});

        return reply(200,
          await store.history(input.businessId,input.offset)
        );
      }

      if (!b || b.accessStatus === "deleting")
        return reply(404,{
          error:"Business unavailable for billing changes"
        });

      if (input.action === "save") {

        await store.save({
          p_business_id:b.id,
          p_business_name:b.name,
          p_expected_revision:input.expectedRevision,
          p_mode:input.mode,
          p_monthly_fee_cents:input.monthlyFeeCents,
          p_trial_start_date:input.trialStartDate,
          p_trial_end_date:input.trialEndDate,
          p_actor_id:auth.actorId
        });

        return reply(200,{success:true});
      }

      await store.record({
        p_business_id:b.id,
        p_request_id:input.requestId,
        p_expected_revision:input.expectedRevision,
        p_amount_cents:input.amountCents,
        p_payment_date:input.paymentDate,
        p_payment_method:input.paymentMethod,
        p_reference:input.reference,
        p_note:input.note,
        p_actor_id:auth.actorId
      });

      return reply(200,{success:true});

    } catch (e) {

      const status = [400,403,409,503].includes(e?.status)
        ?e.status:503;

      return reply(status,{
        error:status===409
          ?"Billing changed or duplicate payment"
          :status===400
            ?"Invalid billing details"
            :status===403
              ?"Administrator required"
              :"Billing unavailable"
      });
    }
  };
}

function dataOf(result) {
  if (result.error) {
    const code = result.error.code;

    throw error(
      ["40001","23505","P0001"].includes(code)?409:
      code==="42501"?403:
      ["23514","23502","22007","22008","22P02","22003"]
        .includes(code)?400:503,
      "Database operation failed"
    );
  }

  return result.data;
}

async function allRows(query) {
  const output = [];

  for (let offset=0;offset<100000;offset+=500) {
    const rows=dataOf(await query().range(offset,offset+499));

    if (!Array.isArray(rows))
      throw Error("Incomplete billing data");

    output.push(...rows);

    if (rows.length<500) return output;
  }

  throw Error("Billing result limit exceeded");
}

const accountFields =
  "business_id,business_name,mode,monthly_fee_cents,trial_start_date,trial_end_date,last_payment_date,next_due_date,revision";

const paymentFields =
  "business_id,request_id,amount_cents,payment_date,next_due_date,payment_method,reference,note,recorded_by,created_at";

export function createBillingStore(db) {
  return {

    async dashboard(today) {

      const [accounts,payments]=await Promise.all([
        allRows(()=>db.from("loyalty_billing_accounts")
          .select(accountFields).order("business_id")),

        allRows(()=>db.from("loyalty_billing_payments")
          .select("amount_cents,business_id,request_id")
          .gte("payment_date",today.slice(0,7)+"-01")
          .lte("payment_date",today)
          .order("business_id").order("request_id"))
      ]);

      const collectedThisMonthCents=payments.reduce((sum,p)=>{

        if (!Number.isSafeInteger(p.amount_cents) ||
            p.amount_cents<=0 ||
            !Number.isSafeInteger(sum+p.amount_cents))
          throw Error("Invalid payment sum");

        return sum+p.amount_cents;
      },0);

      return {accounts,collectedThisMonthCents};
    },

    async accountExists(id) {
      return !!dataOf(await db.from("loyalty_billing_accounts")
        .select("business_id").eq("business_id",id).maybeSingle());
    },

    async history(id,offset) {
      const rows=dataOf(await db.from("loyalty_billing_payments")
        .select(paymentFields).eq("business_id",id)
        .order("payment_date",{ascending:false})
        .order("created_at",{ascending:false})
        .order("request_id").range(offset,offset+50));

      if (!Array.isArray(rows))
        throw Error("Invalid history");

      return {
        payments:rows.slice(0,50),
        hasMore:rows.length>50
      };
    },

    async save(input) {
      dataOf(await db.rpc("loyalty_billing_save",input));
    },

    async record(input) {
      dataOf(await db.rpc("loyalty_billing_record_payment",input));
    }
  };
}
