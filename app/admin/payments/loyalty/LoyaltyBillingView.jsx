import {useEffect,useRef} from "react";

const words = {
  title:["Loyalty Payments","Pagos de Fidelidad"],
  subtitle:["Manage subscriptions, trials and payment history.","Administra suscripciones, pruebas e historial de pagos."],
  booking:["Booking","Reservas"],
  loyalty:["Loyalty","Fidelidad"],
  back:["Back to Admin","Volver a Administración"],
  refresh:["Refresh","Actualizar"],
  businesses:["Businesses","Negocios"],
  trials:["Trials","Pruebas"],
  paid:["Paid","Pagado"],
  attention:["Needs Attention","Requiere atención"],
  pending:["Setup Pending","Configuración pendiente"],
  collected:["Collected This Month","Cobrado este mes"],
  monthlyFee:["Monthly Fee","Mensualidad"],
  trial:["Trial","Prueba"],
  lastPayment:["Last Payment","Último pago"],
  nextDue:["Next Due","Próximo pago"],
  status:["Status","Estado"],
  actions:["Actions","Acciones"],
  edit:["Edit Billing","Editar facturación"],
  record:["Record Payment","Registrar pago"],
  history:["History","Historial"],
  search:["Search businesses","Buscar negocios"],
  empty:["No businesses found.","No se encontraron negocios."],
  loading:["Loading payment information...","Cargando información de pagos..."],
  unavailable:["Billing information unavailable. Please refresh.","Información de pagos no disponible. Actualiza la página."],
  forbidden:["Administrator access required.","Se requiere acceso de administrador."],
  readonly:["Billing changes are currently disabled.","Los cambios de facturación están deshabilitados."],
  unconfigured:["Not configured","Sin configurar"],
  complimentary:["Complimentary","Cortesía"],
  overdue:["Overdue","Vencido"],
  trial_expired:["Trial expired","Prueba vencida"],
  trial_scheduled:["Trial scheduled","Prueba programada"],
  never_paid:["Never paid","Nunca ha pagado"],
  active:["Active","Activo"],
  suspended:["Suspended","Suspendido"],
  deleting:["Deletion in progress","Eliminación en proceso"],
  archived:["Archived business","Negocio archivado"],
  monthly:["Monthly subscription","Suscripción mensual"],
  billingMode:["Billing plan","Plan de facturación"],
  trialStart:["Trial start","Inicio de prueba"],
  trialEnd:["Trial end","Fin de prueba"],
  amount:["Amount received (DOP)","Monto recibido (DOP)"],
  date:["Payment date","Fecha del pago"],
  method:["Payment method","Método de pago"],
  bank_transfer:["Bank transfer","Transferencia bancaria"],
  cash:["Cash","Efectivo"],
  card:["Card","Tarjeta"],
  other:["Other","Otro"],
  reference:["Reference (optional)","Referencia (opcional)"],
  note:["Note (optional)","Nota (opcional)"],
  cancel:["Cancel","Cancelar"],
  close:["Close","Cerrar"],
  save:["Save Billing","Guardar facturación"],
  saving:["Saving...","Guardando..."],
  retry:["Retry same payment","Reintentar el mismo pago"],
  paymentWarning:["Recording a payment renews one subscription month. No money is charged.","Registrar un pago renueva un mes de suscripción. No se realiza ningún cobro."],
  preserve:["Existing payment history is preserved.","Se conserva el historial de pagos existente."],
  projected:["New next due date","Nueva fecha de próximo pago"],
  noHistory:["No payments recorded yet.","Todavía no hay pagos registrados."],
  more:["Load more","Cargar más"],
  invalid:["Check the billing information and try again.","Verifica la información de facturación e intenta nuevamente."],
  conflict:["Billing changed or a duplicate payment was detected. Close, refresh and check the history.","La facturación cambió o se detectó un pago duplicado. Cierra, actualiza y revisa el historial."],
  uncertain:["The payment result could not be confirmed. Retry the same payment or check History before creating another payment.","No se pudo confirmar el pago. Reintenta el mismo pago o revisa el historial antes de registrar otro."],
  configured:["Billing settings saved.","Configuración guardada."],
  recorded:["Payment recorded successfully.","Pago registrado correctamente."],
  closePending:["The result has not been confirmed. Check payment history before recording another payment. Close anyway?","El resultado no está confirmado. Revisa el historial antes de registrar otro pago. ¿Cerrar de todos modos?"],
  amountHelp:["Use the amount actually received.","Usa el monto realmente recibido."],
  noCardDetails:["Do not enter card numbers or banking credentials.","No introduzcas números de tarjeta ni credenciales bancarias."]
};

export function tr(lang,key) {
  return words[key]?.[lang==="es"?1:0] ?? key;
}

export function money(cents,lang="en") {
  if (cents===null || cents===undefined) return "—";

  return "RD$"+new Intl.NumberFormat(
    lang==="es"?"es-DO":"en-US",
    {
      minimumFractionDigits:cents%100?2:0,
      maximumFractionDigits:2
    }
  ).format(cents/100);
}

function dateLabel(value,lang) {
  if (!value) return "—";

  return new Date(value+"T00:00:00Z").toLocaleDateString(
    lang==="es"?"es-DO":"en-US",
    {
      timeZone:"UTC",
      year:"numeric",
      month:"short",
      day:"numeric"
    }
  );
}

export function summarizeBilling(businesses) {
  const current=businesses.filter(
    b=>b.accessStatus!=="archived" &&
       b.accessStatus!=="deleting"
  );

  return {
    businesses:current.length,
    trials:current.filter(b=>b.billingStatus==="trial").length,
    paid:current.filter(b=>b.billingStatus==="paid").length,
    attention:current.filter(b=>
      ["overdue","trial_expired"].includes(b.billingStatus)
    ).length,
    pending:current.filter(b=>
      ["unconfigured","never_paid"].includes(b.billingStatus)
    ).length
  };
}

const buttonClass =
  "rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-bold hover:bg-gray-100 disabled:opacity-40";

const primaryClass =
  "rounded-xl bg-gray-950 px-4 py-2.5 text-sm font-bold text-white hover:bg-gray-800 disabled:opacity-40";

const fieldClass =
  "mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base";

const statusColors = {
  paid:"bg-emerald-100 text-emerald-800",
  trial:"bg-blue-100 text-blue-800",
  trial_scheduled:"bg-blue-50 text-blue-800",
  overdue:"bg-red-100 text-red-800",
  trial_expired:"bg-red-100 text-red-800",
  never_paid:"bg-yellow-100 text-yellow-800",
  unconfigured:"bg-gray-100 text-gray-700",
  complimentary:"bg-purple-100 text-purple-800"
};

const priority = {
  overdue:0,
  trial_expired:1,
  never_paid:2,
  unconfigured:3,
  trial:4,
  trial_scheduled:5,
  paid:6,
  complimentary:7
};

function Status({status,lang}) {
  return (
    <span className={
      "inline-block rounded-full px-3 py-1.5 text-xs font-bold "+
      (statusColors[status] || "bg-gray-100 text-gray-700")
    }>
      {tr(lang,status)}
    </span>
  );
}

function SummaryCard({label,value}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5">
      <p className="text-sm font-semibold text-gray-500">{label}</p>
      <p className="mt-3 text-2xl font-black tracking-tight">{value}</p>
    </div>
  );
}

function Popup({title,children,close,busy,lang}) {
  const ref=useRef(null);

  useEffect(()=>{
    const dialog=ref.current;
    if (dialog && !dialog.open) dialog.showModal();

    return ()=>{
      if(dialog?.open) dialog.close();
    };
  },[]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={event=>{
        event.preventDefault();
        if(!busy) close();
      }}
      className="fixed inset-0 m-auto max-h-[90vh] w-[94%] max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 text-gray-950 shadow-xl backdrop:bg-black/40"
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <h2 className="text-xl font-black">{title}</h2>
        <button
          type="button"
          onClick={close}
          disabled={busy}
          className={buttonClass}
        >
          {tr(lang,"close")}
        </button>
      </div>
      {children}
    </dialog>
  );
}

function Field({label,children}) {
  return (
    <label className="block text-sm font-semibold text-gray-700">
      {label}
      {children}
    </label>
  );
}

function BillingModal({
  modal,lang,busy,today,preview,
  changeField,close,submit,moreHistory
}) {
  if (!modal) return null;

  const t=key=>tr(lang,key);
  const b=modal.business;
  const f=modal.form;

  return (
    <Popup
      title={t(modal.kind==="billing"?"edit":modal.kind==="record"?"record":"history")+" — "+b.name}
      close={close}
      busy={busy}
      lang={lang}
    >

      {modal.error && (
        <div role="alert" className="mb-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          {t(modal.error)}
        </div>
      )}

      {modal.kind==="history" ? (
        <div>
          {modal.loading && (
            <p className="py-4 text-gray-500">{t("loading")}</p>
          )}

          {!modal.loading && !modal.error && !modal.payments.length && (
            <p className="py-5 text-gray-500">{t("noHistory")}</p>
          )}

          {modal.payments.map(p=>(
            <article
              key={p.request_id}
              className="border-b border-gray-100 py-4"
            >
              <div className="flex justify-between gap-4">
                <p className="font-bold">{money(p.amount_cents,lang)}</p>
                <p className="text-sm text-gray-600">{dateLabel(p.payment_date,lang)}</p>
              </div>

              <p className="mt-1 text-sm">{t(p.payment_method)}</p>

              <p className="text-sm text-gray-500">
                {t("nextDue")}: {dateLabel(p.next_due_date,lang)}
              </p>

              {p.reference && (
                <p className="mt-1 break-words text-sm">{p.reference}</p>
              )}

              {p.note && (
                <p className="mt-1 break-words text-sm text-gray-600">{p.note}</p>
              )}
            </article>
          ))}

          {modal.hasMore && (
            <button type="button" onClick={moreHistory}
              disabled={busy} className={buttonClass+" mt-4"}>
              {t("more")}
            </button>
          )}
        </div>
      ) : (
        <form onSubmit={submit}>

          <fieldset disabled={busy || !!modal.retryBody || modal.blocked}
            className="space-y-4">

            {modal.kind==="billing" ? (
              <>
                <Field label={t("billingMode")}>
                  <select className={fieldClass} value={f.mode}
                    onChange={e=>changeField("mode",e.target.value)}>
                    <option value="monthly">{t("monthly")}</option>
                    <option value="complimentary">{t("complimentary")}</option>
                  </select>
                </Field>

                {f.mode==="monthly" && (
                  <>
                    <Field label={t("monthlyFee")+" (DOP)"}>
                      <input className={fieldClass}
                        type="number" required min="0.01"
                        max="999999.99" step="0.01"
                        value={f.monthlyFee}
                        onChange={e=>changeField("monthlyFee",e.target.value)}/>
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label={t("trialStart")}>
                        <input className={fieldClass}
                          type="date" required={!!f.trialEndDate}
                          value={f.trialStartDate}
                          onChange={e=>changeField("trialStartDate",e.target.value)}/>
                      </Field>

                      <Field label={t("trialEnd")}>
                        <input className={fieldClass}
                          type="date" required={!!f.trialStartDate}
                          min={f.trialStartDate || undefined}
                          value={f.trialEndDate}
                          onChange={e=>changeField("trialEndDate",e.target.value)}/>
                      </Field>
                    </div>
                  </>
                )}

                <p className="text-sm text-gray-500">{t("preserve")}</p>
              </>
            ) : (
              <>
                <Field label={t("amount")}>
                  <input className={fieldClass}
                    type="number" min="0.01" max="999999.99"
                    required step="0.01" value={f.amount}
                    onChange={e=>changeField("amount",e.target.value)}/>
                </Field>

                <p className="text-sm text-gray-500">{t("amountHelp")}</p>

                <Field label={t("date")}>
                  <input className={fieldClass}
                    type="date" required max={today}
                    min={b.lastPaymentDate || "2000-01-01"}
                    value={f.paymentDate}
                    onChange={e=>changeField("paymentDate",e.target.value)}/>
                </Field>

                <Field label={t("method")}>
                  <select className={fieldClass}
                    value={f.paymentMethod}
                    onChange={e=>changeField("paymentMethod",e.target.value)}>
                    {["bank_transfer","cash","card","other"].map(
                      value=><option key={value} value={value}>{t(value)}</option>
                    )}
                  </select>
                </Field>

                <Field label={t("reference")}>
                  <input className={fieldClass}
                    maxLength={150} value={f.reference}
                    onChange={e=>changeField("reference",e.target.value)}/>
                </Field>

                <Field label={t("note")}>
                  <textarea className={fieldClass}
                    rows={3} maxLength={500} value={f.note}
                    onChange={e=>changeField("note",e.target.value)}/>
                </Field>

                <p className="text-xs text-gray-500">{t("noCardDetails")}</p>

                {preview && (
                  <div className="rounded-xl bg-emerald-50 p-4">
                    <p className="text-sm text-emerald-800">{t("projected")}</p>
                    <p className="mt-1 font-bold text-emerald-950">
                      {dateLabel(preview,lang)}
                    </p>
                  </div>
                )}

                <p className="text-sm text-gray-500">{t("paymentWarning")}</p>
              </>
            )}
          </fieldset>

          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" disabled={busy}
              onClick={close} className={buttonClass}>
              {t("cancel")}
            </button>

            <button type="submit" disabled={busy || modal.blocked}
              className={primaryClass}>
              {busy?t("saving"):
                modal.retryBody?t("retry"):
                modal.kind==="billing"?t("save"):t("record")}
            </button>
          </div>
        </form>
      )}
    </Popup>
  );
}

export default function LoyaltyBillingView({
  data,lang="en",search="",busy=false,error="",notice="",
  modal,preview,setLang,setSearch,refresh,
  editBilling,recordPayment,openHistory,changeField,
  closeModal,submit,moreHistory
}) {
  const t=key=>tr(lang,key);

  const rows=data?.businesses || [];
  const summary=summarizeBilling(rows);

  const filtered=rows.filter(b=>
    [b.name,b.businessId].join(" ").toLowerCase()
      .includes(search.toLowerCase())
  ).sort((a,b)=>
    Number(a.accessStatus==="archived")-Number(b.accessStatus==="archived") ||
    (priority[a.billingStatus]??99)-(priority[b.billingStatus]??99) ||
    a.name.localeCompare(b.name)
  );

  const cards=[
    ["businesses",summary.businesses],
    ["trials",summary.trials],
    ["paid",summary.paid],
    ["attention",summary.attention],
    ["pending",summary.pending],
    ["collected",money(data?.collectedThisMonthCents,lang)]
  ];

  return (
    <main className="min-h-screen bg-gray-50 text-gray-950">
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-6 sm:py-12">

        <header>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <a href="/admin" className="text-sm font-semibold text-gray-500 hover:underline">
                {t("back")}
              </a>

              <p className="mt-5 text-xs font-black tracking-[0.22em] text-gray-400">
                FLOWPAYDR ADMIN
              </p>

              <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
                {t("title")}
              </h1>

              <p className="mt-2 text-gray-500">{t("subtitle")}</p>
            </div>

            <div className="flex flex-wrap gap-3">
              <select aria-label="Language / Idioma"
                className={buttonClass}
                value={lang}
                onChange={e=>setLang(e.target.value)}>
                <option value="en">English</option>
                <option value="es">Español</option>
              </select>

              <button type="button" className={buttonClass}
                disabled={busy} onClick={refresh}>
                {t("refresh")}
              </button>
            </div>
          </div>

          <nav aria-label="Payment products" className="mt-6 flex gap-2">
            <a href="/admin/payments" className={buttonClass}>
              {t("booking")}
            </a>

            <span aria-current="page" className={primaryClass}>
              {t("loyalty")}
            </span>
          </nav>
        </header>

        {error && (
          <div role="alert" className="mt-6 rounded-xl bg-amber-50 p-4 text-amber-900">
            {t(error)}
          </div>
        )}

        {notice && (
          <div role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 text-emerald-900">
            {t(notice)}
          </div>
        )}

        {!data && !error && (
          <p role="status" className="mt-8 rounded-2xl bg-white p-8 text-gray-500">
            {t("loading")}
          </p>
        )}

        {data && (
          <>
            {!data.writeEnabled && (
              <p className="mt-5 text-sm text-amber-800">{t("readonly")}</p>
            )}

            <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
              {cards.map(([key,value])=>(
                <SummaryCard key={key} label={t(key)} value={value}/>
              ))}
            </div>

            <section className="mt-8 overflow-hidden rounded-2xl border border-gray-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-5">
                <h2 className="text-xl font-black">{t("businesses")}</h2>

                <input className="rounded-xl border border-gray-200 px-4 py-3 text-sm"
                  aria-label={t("search")} placeholder={t("search")}
                  value={search} onChange={e=>setSearch(e.target.value)}/>
              </div>

              {!filtered.length ? (
                <p className="p-8 text-center text-gray-500">{t("empty")}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1050px] text-left">
                    <thead className="bg-gray-50 text-xs font-bold uppercase text-gray-500">
                      <tr>
                        {["businesses","monthlyFee","trial","lastPayment","nextDue","status","actions"]
                          .map(key=>(
                            <th key={key} scope="col" className="px-5 py-4">
                              {t(key)}
                            </th>
                          ))}
                      </tr>
                    </thead>

                    <tbody>
                      {filtered.map(b=>{
                        const editable=data.writeEnabled &&
                          ["active","suspended"].includes(b.accessStatus);

                        return (
                          <tr key={b.businessId} className="border-t border-gray-100">
                            <td className="px-5 py-5">
                              <p className="font-bold">{b.name}</p>

                              {b.accessStatus!=="active" && (
                                <p className="mt-1 text-xs text-gray-500">
                                  {t(b.accessStatus)}
                                </p>
                              )}
                            </td>

                            <td className="px-5 py-5 font-bold">
                              {b.mode==="complimentary"
                                ?money(0,lang)
                                :money(b.monthlyFeeCents,lang)}
                            </td>

                            <td className="px-5 py-5 text-sm">
                              {b.trialEndDate?dateLabel(b.trialEndDate,lang):"—"}
                            </td>

                            <td className="px-5 py-5 text-sm">
                              {dateLabel(b.lastPaymentDate,lang)}
                            </td>

                            <td className="px-5 py-5 text-sm">
                              {dateLabel(b.nextDueDate,lang)}
                            </td>

                            <td className="px-5 py-5">
                              <Status status={b.billingStatus} lang={lang}/>
                            </td>

                            <td className="px-5 py-5">
                              <div className="flex max-w-[280px] flex-wrap gap-2">

                                {editable && (
                                  <button type="button" className={buttonClass}
                                    disabled={busy} onClick={()=>editBilling(b)}>
                                    {t("edit")}
                                  </button>
                                )}

                                {editable && b.mode==="monthly" && (
                                  <button type="button" className={primaryClass}
                                    disabled={busy} onClick={()=>recordPayment(b)}>
                                    {t("record")}
                                  </button>
                                )}

                                <button type="button" className={buttonClass}
                                  disabled={busy} onClick={()=>openHistory(b)}>
                                  {t("history")}
                                </button>

                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        <BillingModal
          modal={modal}
          busy={busy}
          lang={lang}
          today={data?.today}
          preview={preview}
          changeField={changeField}
          close={closeModal}
          submit={submit}
          moreHistory={moreHistory}
        />
      </div>
    </main>
  );
}
