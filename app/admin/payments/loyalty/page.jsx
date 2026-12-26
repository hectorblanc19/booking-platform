"use client";

import {
  useCallback,useEffect,useRef,useState
} from "react";

import {supabase} from "@/lib/supabaseClient";

import {
  billingDraft,paymentDraft,projectedDue,requestForModal
} from "@/lib/loyalty-billing-client.mjs";

import {
  billingDate
} from "@/lib/loyalty-billing-rules.mjs";

import LoyaltyBillingView,{tr} from "./LoyaltyBillingView";

async function adminRequest(body) {

  const {data,error}=await supabase.auth.getSession();

  if(error || !data.session?.access_token)
    throw Object.assign(Error("Authentication required"),{status:401});

  const response=await fetch("/api/admin/loyalty-billing",{
    method:"POST",
    headers:{
      "Content-Type":"application/json",
      Authorization:"Bearer "+data.session.access_token
    },
    body:JSON.stringify(body),
    cache:"no-store"
  });

  if(!response.ok)
    throw Object.assign(Error("Billing request failed"),{
      status:response.status
    });

  return response.json();
}

async function getDashboard() {
  const result=await adminRequest({action:"list"});

  if(!Array.isArray(result.businesses) ||
     !Number.isSafeInteger(result.collectedThisMonthCents) ||
     result.collectedThisMonthCents<0 ||
     typeof result.writeEnabled!=="boolean")
    throw Error("Invalid billing dashboard");

  billingDate(result.today);

  return result;
}

export default function LoyaltyPaymentsPage() {

  const [data,setData]=useState(null);
  const [lang,setLang]=useState("en");
  const [search,setSearch]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [modal,setModal]=useState(null);

  const running=useRef(false);

  const run=useCallback(async task=>{

    if(running.current) return;

    running.current=true;
    setBusy(true);

    try {
      await task();
    } finally {
      running.current=false;
      setBusy(false);
    }

  },[]);

  const accessFailure=useCallback(err=>{

    if(err.status!==401 && err.status!==403)
      return false;

    setData(null);
    setModal(null);
    setNotice("");
    setError("forbidden");

    if(err.status===401)
      window.location.replace("/admin/login");

    return true;

  },[]);

  const refresh=useCallback(()=>run(async()=>{

    setError("");
    setNotice("");

    try {
      setData(await getDashboard());
    } catch(err) {
      setData(null);

      if(!accessFailure(err))
        setError("unavailable");
    }

  }),[run,accessFailure]);

  useEffect(()=>{
    refresh();
  },[refresh]);

  function canEdit(business) {
    return !running.current &&
      data?.writeEnabled===true &&
      ["active","suspended"].includes(business.accessStatus);
  }

  function editBilling(business) {

    if(!canEdit(business)) return;

    setNotice("");
    setModal(billingDraft(business));
  }

  function recordPayment(business) {

    if(!canEdit(business) || business.mode!=="monthly")
      return;

    setNotice("");

    setModal(paymentDraft(
      business,data.today,crypto.randomUUID()
    ));
  }

  function closeModal() {

    if(running.current) return;

    if(modal?.retryBody &&
       !window.confirm(tr(lang,"closePending")))
      return;

    setModal(null);
  }

  function changeField(key,value) {

    if(running.current) return;

    setModal(previous=>{
      if(!previous?.form ||
         previous.retryBody ||
         previous.blocked)
        return previous;

      return {
        ...previous,
        error:"",
        form:{
          ...previous.form,
          [key]:value
        }
      };
    });
  }

  async function submit(event) {

    event.preventDefault();

    if(!modal || modal.blocked ||
       !canEdit(modal.business))
      return;

    let body;

    try {
      body=requestForModal(modal,data.today);
    } catch {
      setModal(previous=>({...previous,error:"invalid"}));
      return;
    }

    const recording=modal.kind==="record";

    await run(async()=>{

      setModal(previous=>({...previous,error:""}));

      try {
        const result=await adminRequest(body);

        if(result.success!==true)
          throw Error("Payment result unavailable");

      } catch(err) {

        if(accessFailure(err)) return;

        if(err.status===409) {
          setModal(previous=>({
            ...previous,
            error:"conflict",
            blocked:true
          }));
          return;
        }

        if(err.status===400) {
          setModal(previous=>({
            ...previous,
            error:"invalid"
          }));
          return;
        }

        setModal(previous=>({
          ...previous,
          error:recording?"uncertain":"unavailable",
          ...(recording?{retryBody:body}:{})
        }));

        return;
      }

      setModal(null);
      setNotice(recording?"recorded":"configured");

      try {
        setData(await getDashboard());
        setError("");
      } catch(err) {
        setData(null);

        if(!accessFailure(err))
          setError("unavailable");
      }
    });
  }

  async function loadHistory(business,offset) {

    try {
      const result=await adminRequest({
        action:"history",
        businessId:business.businessId,
        offset
      });

      if(!Array.isArray(result.payments) ||
         typeof result.hasMore!=="boolean" ||
         result.payments.some(
           p=>p.business_id!==business.businessId
         ))
        throw Error("Invalid payment history");

      setModal(previous=>{

        if(previous?.kind!=="history" ||
           previous.business.businessId!==business.businessId)
          return previous;

        const combined=new Map(
          [...(offset?previous.payments:[]),...result.payments]
            .map(p=>[p.request_id,p])
        );

        return {
          ...previous,
          payments:[...combined.values()],
          hasMore:result.hasMore,
          offset:offset+result.payments.length,
          loading:false,
          error:""
        };
      });

    } catch(err) {

      if(accessFailure(err)) return;

      setModal(previous=>previous?{
        ...previous,
        loading:false,
        error:"unavailable"
      }:previous);
    }
  }

  function openHistory(business) {

    if(running.current || !data) return;

    setModal({
      kind:"history",
      business,
      payments:[],
      offset:0,
      hasMore:false,
      loading:true
    });

    run(()=>loadHistory(business,0));
  }

  function moreHistory() {

    if(running.current ||
       modal?.kind!=="history" ||
       !modal.hasMore) return;

    setModal(previous=>({...previous,loading:true,error:""}));

    run(()=>loadHistory(modal.business,modal.offset));
  }

  return (
    <LoyaltyBillingView
      data={data}
      lang={lang}
      search={search}
      busy={busy}
      error={error}
      notice={notice}
      modal={modal}
      preview={projectedDue(modal,data?.today)}
      setLang={setLang}
      setSearch={setSearch}
      refresh={refresh}
      editBilling={editBilling}
      recordPayment={recordPayment}
      openHistory={openHistory}
      changeField={changeField}
      closeModal={closeModal}
      submit={submit}
      moreHistory={moreHistory}
    />
  );
}
