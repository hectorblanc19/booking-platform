"use client";

import { useEffect, useState } from "react";

const labels = {
  en: {
    back: "Back to businesses",
    title: "Business setup",
    description: "Support overview. Editing requires owner authorization.",
    loading: "Loading business configuration...",
    unavailable: "Business configuration unavailable.",
    refresh: "Refresh",
    customers: "Customers",
    branding: "Wallet branding",
    logo: "Business logo",
    color: "Card color",
    rewards: "Loyalty rewards",
    goal: "Visit goal",
    reward: "Reward",
    locked: "Existing customer rewards are protected.",
    noProgram: "No active visit rewards program.",
    review: "Multiple active programs require review.",
    location: "Business location",
    address: "Location configured",
    confirmed: "Location confirmed",
    nearby: "Nearby notifications",
    wallet: "Wallet activation",
    yes: "Yes",
    no: "No",
    default: "Default",
    enabled: "Enabled",
    disabled: "Disabled"
  },
  es: {
    back: "Volver a negocios",
    title: "Configuración del negocio",
    description: "Vista de soporte. Los cambios requieren autorización del dueño.",
    loading: "Cargando configuración...",
    unavailable: "Configuración no disponible.",
    refresh: "Actualizar",
    customers: "Clientes",
    branding: "Diseño de la tarjeta",
    logo: "Logo del negocio",
    color: "Color de tarjeta",
    rewards: "Recompensas",
    goal: "Meta de visitas",
    reward: "Recompensa",
    locked: "Las recompensas existentes están protegidas.",
    noProgram: "No hay programa de visitas activo.",
    review: "Hay varios programas activos que requieren revisión.",
    location: "Ubicación del negocio",
    address: "Ubicación configurada",
    confirmed: "Ubicación confirmada",
    nearby: "Notificaciones cercanas",
    wallet: "Activación de Wallet",
    yes: "Sí",
    no: "No",
    default: "Predeterminado",
    enabled: "Habilitado",
    disabled: "Deshabilitado"
  }
};

const editorCopy = {
  en: {
    title: "Support authorization",
    code: "Owner support code",
    authorize: "Authorize",
    instructions: "Ask the business owner to authorize support from their Loyalty Settings page.",
    expires: "Authorized until",
    category: "Business category",
    color: "Card color (#RRGGBB)",
    logo: "New HTTPS logo URL",
    note: "Leave the logo or color blank to keep the existing value.",
    openDashboard: "Open Business Dashboard",
    launchError: "Could not open the dashboard. Refresh and try again.",
    save: "Save setup changes",
    confirm: "Save these business setup changes?"
  },
  es: {
    title: "Autorizaci\u00f3n de soporte",
    code: "C\u00f3digo de soporte del due\u00f1o",
    authorize: "Autorizar",
    instructions: "Pide al due\u00f1o que autorice el soporte desde su configuraci\u00f3n de fidelidad.",
    expires: "Autorizado hasta",
    category: "Categor\u00eda del negocio",
    color: "Color de tarjeta (#RRGGBB)",
    logo: "Nueva URL HTTPS del logo",
    note: "Deja el logo o color vac\u00edo para conservar el valor actual.",
    openDashboard: "Abrir panel del negocio",
    launchError: "No se pudo abrir el panel. Actualiza e intenta nuevamente.",
    save: "Guardar cambios",
    confirm: "\u00bfGuardar estos cambios?"
  }
};

function SupportEditor({lang,data,loading,claimAccess,saveSettings,openDashboard,launchError}) {
  const t = editorCopy[lang];

  const [code,setCode] = useState("");
  const [category,setCategory] = useState(data.businessType || "");
  const [color,setColor] = useState(data.branding.cardColor || "");
  const [logo,setLogo] = useState("");
  const [now,setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()),1000);
    return () => window.clearInterval(timer);
  },[]);

  const authorized = data.authorizationExpiresAt > now;

  const inputClass =
    "w-full rounded-lg border border-gray-300 px-3 py-2";

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="font-bold">{t.title}</h2>

      {!authorized ? (
        <form className="mt-4 space-y-3" onSubmit={event => {
          event.preventDefault();
          const value = code.trim().toLowerCase();
          setCode("");
          claimAccess(value);
        }}>
          <p className="text-sm text-gray-600">{t.instructions}</p>
          <label className="block">
            <span className="text-sm font-medium">{t.code}</span>
            <input type="password" autoComplete="off"
              required pattern="[a-fA-F0-9]{32}"
              maxLength={32} value={code}
              disabled={loading}
              onChange={event => setCode(event.target.value)}
              className={inputClass} />
          </label>

          <button disabled={loading}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-white disabled:opacity-50">
            {t.authorize}
          </button>
        </form>
      ) : (
        <form className="mt-4 space-y-4" onSubmit={event => {
          event.preventDefault();

          if (!window.confirm(t.confirm)) return;

          saveSettings({
            businessType: category,
            cardColor: color.trim() || null,
            logoUrl: logo.trim() || null
          });
        }}>

          <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
            {t.expires}: {new Date(data.authorizationExpiresAt).toLocaleTimeString()}
          </p>

          {data.dashboardEnabled === true && (
            <div className="space-y-3">
              <button type="button" onClick={openDashboard} disabled={loading}
                className="w-full rounded-lg bg-emerald-800 px-5 py-4 font-bold text-white disabled:opacity-50">
                {t.openDashboard}
              </button>

              {launchError && (
                <p role="alert" className="text-sm text-amber-800">{t.launchError}</p>
              )}
            </div>
          )}

          <fieldset disabled={loading} className="space-y-4">
            <label className="block">
              <span className="text-sm font-medium">{t.category}</span>
              <input value={category} maxLength={100}
                onChange={event => setCategory(event.target.value)}
                className={inputClass} />
            </label>

            <label className="block">
              <span className="text-sm font-medium">{t.color}</span>
              <input value={color} maxLength={7}
                pattern="#[a-fA-F0-9]{6}"
                placeholder="#123456"
                onChange={event => setColor(event.target.value)}
                className={inputClass} />
            </label>

            <label className="block">
              <span className="text-sm font-medium">{t.logo}</span>
              <input type="url" value={logo} maxLength={2048}
                placeholder="https://"
                onChange={event => setLogo(event.target.value)}
                className={inputClass} />
            </label>

            <p className="text-sm text-gray-600">{t.note}</p>

            <button className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white">
              {t.save}
            </button>
          </fieldset>
        </form>
      )}
    </section>
  );
}

function Detail({label, children}) {
  return (
    <div className="flex justify-between gap-4 border-b border-gray-100 py-3 last:border-0">
      <dt className="text-sm text-gray-600">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

export default function BusinessSupportView({
  lang, business, data, loading, error, close, refresh, claimAccess, saveSettings, openDashboard, launchError
}) {
  const t = labels[lang];
  const yesNo = value => value ? t.yes : t.no;

  return (
    <main className="min-h-screen bg-gray-50 p-4 text-gray-900 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="rounded-2xl bg-emerald-950 p-6 text-white">
          <button onClick={close} className="mb-4 rounded-lg border border-emerald-700 px-4 py-2">
            {t.back}
          </button>
          <p className="text-sm text-emerald-200">FlowPayDR Admin</p>
          <h1 className="mt-2 text-2xl font-bold">{business.name}</h1>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold">{t.title}</h2>
            <p className="text-sm text-gray-600">{t.description}</p>
          </div>
          <button onClick={refresh} disabled={loading}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-white disabled:opacity-50">
            {t.refresh}
          </button>
        </div>

        {loading && <p role="status">{t.loading}</p>}
        {error && (
          <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-900">
            {t.unavailable}
          </p>
        )}

        {data && !error && (
          <>
            {data.editingEnabled && (
              <SupportEditor
                key={data.businessId + ":" + data.settingsRevision + ":" + data.authorizationExpiresAt}
                lang={lang}
                data={data}
                loading={loading}
                claimAccess={claimAccess}
                saveSettings={saveSettings}
                openDashboard={openDashboard}
                launchError={launchError}
              />
            )}
            <div className="rounded-xl border bg-white p-5">
              <p className="text-sm text-gray-600">{t.customers}</p>
              <p className="mt-1 text-3xl font-bold text-emerald-950">{data.customers}</p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <section className="rounded-xl border bg-white p-5">
                <h2 className="font-bold">{t.branding}</h2>
                <dl>
                  <Detail label={t.logo}>{yesNo(data.branding.logoConfigured)}</Detail>
                  <Detail label={t.color}>{data.branding.cardColor || t.default}</Detail>
                </dl>
              </section>

              <section className="rounded-xl border bg-white p-5">
                <h2 className="font-bold">{t.rewards}</h2>
                {data.rewards.multiplePrograms ? (
                  <p className="mt-3 text-amber-800">{t.review}</p>
                ) : data.rewards.program ? (
                  <dl>
                    <Detail label={t.goal}>{data.rewards.program.goal}</Detail>
                    <Detail label={t.reward}>{data.rewards.program.reward_name}</Detail>
                  </dl>
                ) : <p className="mt-3 text-gray-600">{t.noProgram}</p>}
                {data.rewards.rewardFieldsLocked && (
                  <p className="mt-3 text-sm text-gray-600">{t.locked}</p>
                )}
              </section>

              <section className="rounded-xl border bg-white p-5">
                <h2 className="font-bold">{t.location}</h2>
                <dl>
                  <Detail label={t.address}>{yesNo(data.location.configured)}</Detail>
                  <Detail label={t.confirmed}>{yesNo(data.location.confirmed)}</Detail>
                  <Detail label={t.nearby}>{yesNo(data.location.nearbyEnabled)}</Detail>
                </dl>
              </section>

              <section className="rounded-xl border bg-white p-5">
                <h2 className="font-bold">{t.wallet}</h2>
                <p className="mt-3">{data.wallet.enabled ? t.enabled : t.disabled}</p>
              </section>
            </div>
          </>
        )}
      </div>
    </main>
  );
}