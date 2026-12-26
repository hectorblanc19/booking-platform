import {
  amountInCents,billingDate,nextMonthlyDue
} from "./loyalty-billing-rules.mjs";

export function billingDraft(business) {
  return {
    kind:"billing",
    business,
    form:{
      mode:business.mode || "monthly",
      monthlyFee:business.monthlyFeeCents==null
        ?""
        :String(business.monthlyFeeCents/100),
      trialStartDate:business.trialStartDate || "",
      trialEndDate:business.trialEndDate || ""
    }
  };
}

export function paymentDraft(business,today,requestId) {
  return {
    kind:"record",
    business,
    requestId,
    form:{
      amount:business.monthlyFeeCents==null
        ?""
        :String(business.monthlyFeeCents/100),
      paymentDate:today,
      paymentMethod:"bank_transfer",
      reference:"",
      note:""
    }
  };
}

export function projectedDue(modal,today) {
  if (modal?.kind!=="record") return null;

  try {
    const date=billingDate(modal.form.paymentDate);
    const b=modal.business;

    if(date>today || (
      b.lastPaymentDate && date<b.lastPaymentDate
    )) return null;

    const prior=b.nextDueDate ?? b.trialEndDate ?? date;

    return nextMonthlyDue(date>prior?date:prior);

  } catch {
    return null;
  }
}

export function requestForModal(modal,today) {

  if (modal.retryBody) return modal.retryBody;

  const b=modal.business;
  const f=modal.form;

  const base={
    businessId:b.businessId,
    expectedRevision:b.revision
  };

  if (modal.kind==="billing") {

    if(f.mode==="complimentary") return {
      action:"save",
      ...base,
      mode:f.mode,
      monthlyFee:null,
      trialStartDate:null,
      trialEndDate:null
    };

    if(f.mode!=="monthly")
      throw Error("Invalid mode");

    amountInCents(f.monthlyFee);

    const start=f.trialStartDate || null;
    const end=f.trialEndDate || null;

    if ((start!==null || end!==null) &&
        billingDate(start)>billingDate(end))
      throw Error("Invalid trial");

    return {
      action:"save",
      ...base,
      mode:f.mode,
      monthlyFee:f.monthlyFee,
      trialStartDate:start,
      trialEndDate:end
    };
  }

  if(modal.kind!=="record" || !projectedDue(modal,today))
    throw Error("Invalid payment");

  amountInCents(f.amount);

  if(!["bank_transfer","cash","card","other"].includes(f.paymentMethod) ||
     f.reference.length>150 ||
     f.note.length>500)
    throw Error("Invalid payment");

  return {
    action:"record",
    ...base,
    requestId:modal.requestId,
    amount:f.amount,
    paymentDate:f.paymentDate,
    paymentMethod:f.paymentMethod,
    reference:f.reference.trim() || null,
    note:f.note.trim() || null
  };
}
