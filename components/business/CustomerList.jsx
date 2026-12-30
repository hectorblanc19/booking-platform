"use client";

import { useEffect, useState } from "react";
import { useBusinessCustomerQuery } from "@/lib/use-business-customer-query";

const PAGE_SIZE = 10;

function customerKey(customer) {
  return customer.key;
}

function formatDate(date, time, lang) {
  if (!date) return "-";

  const value = new Date(
    `${String(date).slice(0, 10)}T${String(time || "00:00").slice(0, 5)}:00`
  );

  if (Number.isNaN(value.getTime())) {
    return `${date} ${time || ""}`;
  }

  return new Intl.DateTimeFormat(
    lang === "es" ? "es-DO" : "en-US",
    {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }
  ).format(value);
}

function appointmentStatus(status, lang) {
  const key = String(status || "").toLowerCase();

  const statuses = {
    completed: {
      es: "Completada",
      en: "Completed",
      color: "bg-green-100 text-green-800",
    },
    confirmed: {
      es: "Confirmada",
      en: "Confirmed",
      color: "bg-blue-100 text-blue-800",
    },
    cancelled: {
      es: "Cancelada",
      en: "Cancelled",
      color: "bg-red-100 text-red-800",
    },
    canceled: {
      es: "Cancelada",
      en: "Cancelled",
      color: "bg-red-100 text-red-800",
    },
    no_show: {
      es: "No asistió",
      en: "No-show",
      color: "bg-amber-100 text-amber-800",
    },
  };

  return (
    statuses[key] || {
      es: status || "-",
      en: status || "-",
      color: "bg-gray-100 text-gray-700",
    }
  );
}

export default function CustomerList({ t, lang, businessId }) {
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const selectedKey = selected?.key || null;
  const [historyPage, setHistoryPage] = useState(1);

  const directory = useBusinessCustomerQuery(
    businessId,
    { mode: "customers", search, page: currentPage }
  );

  const historyQuery = useBusinessCustomerQuery(
    businessId,
    {
      mode: "customer-history",
      customerKey: selectedKey,
      page: historyPage
    },
    Boolean(selectedKey)
  );

  const visible = directory.data?.customers || [];
  const directoryTotal = directory.data?.total || 0;

  const totalPages = Math.max(
    1, Math.ceil(directoryTotal / PAGE_SIZE)
  );

  const startIndex = (currentPage - 1) * PAGE_SIZE;

  const visibleHistory = historyQuery.data?.appointments || [];
  const historyTotal = historyQuery.data?.total || 0;

  const historyTotalPages = Math.max(
    1, Math.ceil(historyTotal / PAGE_SIZE)
  );

  const completed = historyQuery.data?.completed ?? "-";
  const cancelled = historyQuery.data?.cancelled ?? "-";
  const noShows = historyQuery.data?.noShows ?? "-";

  useEffect(() => {
    if (directory.status === "ready" && currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [directory.status, currentPage, totalPages]);

  useEffect(() => {
    if (
      historyQuery.status === "ready" &&
      historyPage > historyTotalPages
    ) {
      setHistoryPage(historyTotalPages);
    }
  }, [historyQuery.status, historyPage, historyTotalPages]);

  const es = lang === "es";

  const labels = {
    search: es
      ? "Buscar por nombre, teléfono o correo..."
      : "Search by name, phone or email...",
    select: es
      ? "Selecciona un cliente para ver su historial."
      : "Select a customer to view appointment history.",
    history: es ? "Historial de citas" : "Appointment history",
    appointments: es ? "Citas totales" : "Total appointments",
    completed: es ? "Completadas" : "Completed",
    cancelled: es ? "Canceladas" : "Cancelled",
    noShows: es ? "No asistió" : "No-show",
    empty: es ? "No hay clientes todavía." : "No customers yet.",
    noResults: es ? "No se encontraron clientes." : "No customers found.",
    noHistory: es ? "No hay citas." : "No appointments.",
    page: es ? "Página" : "Page",
    of: es ? "de" : "of",
    previous: es ? "Anterior" : "Previous",
    next: es ? "Siguiente" : "Next",
    last: es ? "Última cita" : "Last appointment",
    close: es ? "Cerrar historial" : "Close history",
  };

  return (
    <section className="mb-12">
      <h2 className="text-2xl font-semibold mb-4">
        {t[lang].customerList}
      </h2>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
        <div className="lg:col-span-2 bg-white border rounded-xl shadow-sm p-4">
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setCurrentPage(1);
            }}
            placeholder={labels.search}
            className="w-full border rounded-lg px-3 py-2 mb-4"
          />

          {directory.status === "loading" && (
            <p role="status">
              {es ? "Cargando clientes..." : "Loading customers..."}
            </p>
          )}

          {directory.status === "error" && (
            <div role="alert">
              <p>{es ? "Error al cargar clientes." : "Could not load customers."}</p>
              <button onClick={directory.retry} className="underline">
                {es ? "Reintentar" : "Retry"}
              </button>
            </div>
          )}

          {directory.status === "ready" && directoryTotal === 0 && !search.trim() && (
            <p className="text-gray-500 text-sm">{labels.empty}</p>
          )}

          {directory.status === "ready" && directoryTotal === 0 && search.trim() && (
            <p className="text-gray-500 text-sm">{labels.noResults}</p>
          )}

          <div className="space-y-2">
            {visible.map((customer, index) => {
              const key = customerKey(customer);
              const active = key === selectedKey;

              return (
                <button
                  type="button"
                  key={`${key}-${startIndex + index}`}
                  onClick={() =>
                    {
                      setSelected(active ? null : customer);
                      setHistoryPage(1);
                    }
                  }
                  className={`w-full text-left border rounded-xl p-3 transition ${
                    active
                      ? "border-blue-500 bg-blue-50 ring-1 ring-blue-200"
                      : "bg-white hover:bg-gray-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-semibold shrink-0">
                      {String(customer.name || "?").charAt(0).toUpperCase()}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="font-semibold truncate">
                        {customer.name || "-"}
                      </p>
                      <p className="text-sm text-gray-500">
                        {customer.count} {t[lang].appointments}
                      </p>
                      <p className="text-xs text-gray-500 truncate">
                        {customer.phone || customer.email || ""}
                      </p>
                    </div>

                    <span className="text-blue-600 text-lg">
                      {active ? "-" : ">"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-2 mt-4 pt-4 border-t">
              <button
                type="button"
                onClick={() =>
                  setCurrentPage((page) => Math.max(1, page - 1))
                }
                disabled={currentPage === 1}
                className="px-3 py-2 border rounded-lg text-sm disabled:opacity-40"
              >
                {labels.previous}
              </button>

              <span className="text-xs text-gray-600">
                {labels.page} {currentPage} {labels.of} {totalPages}
              </span>

              <button
                type="button"
                onClick={() =>
                  setCurrentPage((page) =>
                    Math.min(totalPages, page + 1)
                  )
                }
                disabled={currentPage === totalPages}
                className="px-3 py-2 border rounded-lg text-sm disabled:opacity-40"
              >
                {labels.next}
              </button>
            </div>
          )}
        </div>

        <div className="lg:col-span-3 bg-white border rounded-xl shadow-sm p-5">
          {!selected ? (
            <div className="text-center py-14 text-gray-500">
              <div className="text-4xl mb-3">{"\uD83D\uDC64"}</div>
              <p>{labels.select}</p>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 border-b pb-4 mb-4">
                <div className="min-w-0">
                  <h3 className="text-xl font-bold break-words">
                    {selected.name}
                  </h3>

                  {selected.email && (
                    <p className="text-sm text-gray-600 break-all">
                      {selected.email}
                    </p>
                  )}

                  {selected.phone && (() => {
                    const digits = String(selected.phone).replace(/\D/g, "");

                    return digits ? (
                      <a
                        href={`https://wa.me/${digits}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-green-700 underline"
                      >
                        {selected.phone}
                      </a>
                    ) : (
                      <p className="text-sm">{selected.phone}</p>
                    );
                  })()}
                </div>

                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="text-sm border rounded-lg px-3 py-2 shrink-0"
                >
                  {labels.close}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-6">
                {[
                  [labels.appointments, historyQuery.status === "ready" ? historyTotal : "-", "text-blue-700"],
                  [labels.completed, completed, "text-green-700"],
                  [labels.cancelled, cancelled, "text-red-700"],
                  [labels.noShows, noShows, "text-amber-700"],
                ].map(([label, value, color]) => (
                  <div
                    key={label}
                    className="border rounded-xl p-3 bg-gray-50"
                  >
                    <p className={`text-2xl font-bold ${color}`}>
                      {value}
                    </p>
                    <p className="text-xs text-gray-600">{label}</p>
                  </div>
                ))}
              </div>

              <h4 className="font-semibold text-lg mb-3">
                {labels.history}
              </h4>

              {historyQuery.status === "loading" ? (
                <p role="status">
                  {es ? "Cargando historial..." : "Loading history..."}
                </p>
              ) : historyQuery.status === "error" ? (
                <div role="alert">
                  <p>{es ? "Error al cargar historial." : "Could not load history."}</p>
                  <button onClick={historyQuery.retry} className="underline">
                    {es ? "Reintentar" : "Retry"}
                  </button>
                </div>
              ) : historyTotal === 0 ? (
                <p className="text-sm text-gray-500">
                  {labels.noHistory}
                </p>
              ) : (
                <div className="space-y-3">
                  {visibleHistory.map((appointment, index) => {
                    const status = appointmentStatus(
                      appointment.status,
                      lang
                    );

                    return (
                      <div
                        key={appointment.id || index}
                        className="border rounded-xl p-4 hover:bg-gray-50"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold break-words">
                              {appointment.service ||
                                (es ? "Servicio" : "Service")}
                            </p>

                            <p className="text-sm text-gray-500 mt-1">
                              {formatDate(
                                appointment.date,
                                appointment.time,
                                lang
                              )}
                            </p>
                          </div>

                          <span
                            className={`text-xs font-semibold px-3 py-1 rounded-full shrink-0 ${status.color}`}
                          >
                            {status[es ? "es" : "en"]}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {historyTotalPages > 1 && (
                <div className="flex items-center justify-between gap-2 mt-4 pt-4 border-t">
                  <button
                    type="button"
                    onClick={() =>
                      setHistoryPage((page) => Math.max(1, page - 1))
                    }
                    disabled={historyPage === 1}
                    className="px-3 py-2 border rounded-lg text-sm disabled:opacity-40"
                  >
                    {labels.previous}
                  </button>

                  <span className="text-xs text-gray-600">
                    {labels.page} {historyPage} {labels.of} {historyTotalPages}
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      setHistoryPage((page) =>
                        Math.min(historyTotalPages, page + 1)
                      )
                    }
                    disabled={historyPage === historyTotalPages}
                    className="px-3 py-2 border rounded-lg text-sm disabled:opacity-40"
                  >
                    {labels.next}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
