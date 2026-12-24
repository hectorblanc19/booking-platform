"use client";

export const copy = {
  en: {
    title: "Loyalty administration",
    description: "Manage business access and registration activity.",
    businesses: "Businesses",
    active: "Active",
    suspended: "Suspended",
    customers: "Customers",
    business: "Business",
    type: "Business type",
    status: "Status",
    registered: "Registered",
    action: "Action",
    manage: "Manage",
    suspend: "Suspend",
    reactivate: "Reactivate",
    deleting: "Deletion in progress",
    search: "Search businesses",
    refresh: "Refresh",
    loading: "Loading Loyalty...",
    unavailable: "Loyalty connection unavailable. Please refresh.",
    forbidden: "Administrator access required.",
    conflict: "Status changed or operations are processing. Refresh and try again.",
    saved: "Business status updated.",
    uncertain: "The update could not be confirmed. Refresh before trying again.",
    unknownDate: "Before registration tracking",
    activity: "Recent registrations",
    newBusiness: "New business",
    newCustomer: "New customer",
    noEvents: "No registration activity recorded yet.",
    noBusinesses: "No businesses found.",
    suspendConfirm: "Suspend this business? Its customer records and earned rewards will be preserved.",
    reactivateConfirm: "Reactivate this business?",
    loadingEvents: "Loading additional registration activity...",
    activityInfo: "Automatically refreshed every 30 seconds while open."
  },
  es: {
    title: "Administración de fidelidad",
    description: "Administra el acceso de negocios y los nuevos registros.",
    businesses: "Negocios",
    active: "Activos",
    suspended: "Suspendidos",
    customers: "Clientes",
    business: "Negocio",
    type: "Tipo de negocio",
    status: "Estado",
    registered: "Registro",
    action: "Acción",
    manage: "Administrar",
    suspend: "Suspender",
    reactivate: "Reactivar",
    deleting: "Eliminación en proceso",
    search: "Buscar negocios",
    refresh: "Actualizar",
    loading: "Cargando fidelidad...",
    unavailable: "Conexión no disponible. Actualiza la página.",
    forbidden: "Se requiere acceso de administrador.",
    conflict: "El estado cambió o hay operaciones en proceso. Actualiza e intenta nuevamente.",
    saved: "Estado del negocio actualizado.",
    uncertain: "No se pudo confirmar el cambio. Actualiza antes de volver a intentar.",
    unknownDate: "Antes del seguimiento de registros",
    activity: "Registros recientes",
    newBusiness: "Nuevo negocio",
    newCustomer: "Nuevo cliente",
    noEvents: "Todavía no hay registros recientes.",
    noBusinesses: "No se encontraron negocios.",
    suspendConfirm: "¿Suspender este negocio? Se conservarán los datos y las recompensas de sus clientes.",
    reactivateConfirm: "¿Reactivar este negocio?",
    loadingEvents: "Cargando registros adicionales...",
    activityInfo: "Actualización automática cada 30 segundos mientras está abierta."
  }
};

export default function LoyaltyAdminView({
  lang, setLang, businesses, events, search, setSearch,
  busy, error, notice, moreEvents, refresh, changeStatus, manageBusiness
}) {
  const t = copy[lang];

  function formatDate(value) {
    if (!value) return t.unknownDate;

    return new Intl.DateTimeFormat(
      lang === "es" ? "es" : "en-US",
      { dateStyle: "medium", timeStyle: "short" }
    ).format(new Date(value));
  }

  const rows = businesses || [];
  const filtered = rows.filter(b =>
    [b.name, b.business_type, b.id].join(" ")
      .toLowerCase().includes(search.trim().toLowerCase())
  );

  const totals = [
    [t.businesses, rows.length],
    [t.active, rows.filter(b => b.status === "active" && !b.deletion_status).length],
    [t.suspended, rows.filter(b => b.status === "suspended" && !b.deletion_status).length],
    [t.customers, rows.reduce((sum, b) => sum + Number(b.customers || 0), 0)]
  ];

  return (
    <main className="min-h-screen bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">

        <header className="rounded-2xl bg-emerald-950 p-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-xl font-bold">FlowPayDR Admin</h1>
            <select
              aria-label="Language"
              value={lang}
              onChange={e => setLang(e.target.value)}
              className="rounded-lg bg-white px-3 py-2 text-gray-900"
            >
              <option value="en">English</option>
              <option value="es">Español</option>
            </select>
          </div>

          <nav className="mt-5 flex gap-3" aria-label="Admin services">
            <a href="/admin" className="rounded-lg border border-emerald-700 px-4 py-2">
              Booking
            </a>
            <span aria-current="page" className="rounded-lg bg-white px-4 py-2 font-semibold text-emerald-950">
              Loyalty
            </span>
          </nav>
        </header>

        <section className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold">{t.title}</h2>
            <p className="mt-1 text-sm text-gray-600">{t.description}</p>
          </div>
          <button
            onClick={refresh}
            disabled={busy}
            className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
          >
            {t.refresh}
          </button>
        </section>

        {error && (
          <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
            {t[error]}
          </p>
        )}

        {notice && !error && (
          <p role="status" className="rounded-lg bg-emerald-100 p-4 text-emerald-900">
            {t[notice]}
          </p>
        )}

        {businesses === null && !error && (
          <p role="status">{t.loading}</p>
        )}

        {businesses !== null && (
          <>
            <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {totals.map(([label, value]) => (
                <div key={label} className="rounded-xl border border-gray-200 bg-white p-5">
                  <p className="text-sm text-gray-600">{label}</p>
                  <p className="mt-2 text-3xl font-bold text-emerald-950">{value}</p>
                </div>
              ))}
            </section>

            <section className="rounded-xl border border-gray-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b p-5">
                <h2 className="text-lg font-bold">{t.businesses}</h2>
                <input
                  aria-label={t.search}
                  placeholder={t.search}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 sm:w-64"
                />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 text-gray-600">
                    <tr>
                      {[t.business, t.status, t.customers, t.registered, t.action].map(label =>
                        <th key={label} scope="col" className="whitespace-nowrap p-4">{label}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(b => (
                      <tr key={b.id} className="border-t border-gray-100">
                        <td className="min-w-40 p-4">
                          <div className="font-semibold">{b.name}</div>
                          <div className="text-xs text-gray-500">{b.business_type || ""}</div>
                        </td>
                        <td className="p-4">
                          <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${
                            b.deletion_status || b.status === "suspended"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-emerald-100 text-emerald-900"
                          }`}>
                            {b.deletion_status ? t.deleting :
                              b.status === "suspended" ? t.suspended : t.active}
                          </span>
                        </td>
                        <td className="p-4 font-medium">{b.customers}</td>
                        <td className="p-4 text-gray-600">{formatDate(b.registered_at)}</td>
                        <td className="p-4">
                          <div className="flex flex-wrap gap-2">
                          {b.status === "active" && !b.deletion_status && (
                            <button
                              disabled={busy || Boolean(error)}
                              onClick={() => manageBusiness(b)}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 font-semibold text-emerald-800 disabled:opacity-40"
                            >
                              {t.manage}
                            </button>
                          )}
                          {!b.deletion_status && (
                            <button
                              disabled={busy || Boolean(error)}
                              onClick={() => changeStatus(b)}
                              className={`rounded-lg border px-3 py-2 font-semibold disabled:opacity-40 ${
                                b.status === "active"
                                  ? "border-red-200 text-red-700"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
                              }`}
                            >
                              {b.status === "active" ? t.suspend : t.reactivate}
                            </button>
                          )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filtered.length === 0 && (
                  <p className="p-5 text-gray-600">{t.noBusinesses}</p>
                )}
              </div>
            </section>

            <section className="rounded-xl border border-gray-200 bg-white p-5">
              <h2 className="text-lg font-bold">{t.activity}</h2>
              <p className="mt-1 text-xs text-gray-500">{t.activityInfo}</p>

              {events.length === 0 && (
                <p className="py-5 text-sm text-gray-600">{t.noEvents}</p>
              )}

              {events.map(event => (
                <div key={event.id} className="flex flex-wrap justify-between gap-2 border-b border-gray-100 py-4">
                  <div>
                    <p className="font-semibold">{event.business_name}</p>
                    <p className="text-sm text-gray-600">
                      {event.event_type === "business_registered" ? t.newBusiness : t.newCustomer}
                    </p>
                  </div>
                  <time className="text-sm text-gray-500">
                    {formatDate(event.created_at)}
                  </time>
                </div>
              ))}

              {moreEvents && <p className="pt-3 text-sm text-gray-500">{t.loadingEvents}</p>}
            </section>
          </>
        )}
      </div>
    </main>
  );
}