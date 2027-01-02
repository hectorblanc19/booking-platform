"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

async function request(input) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  if (!token) throw Error("Please sign in again.");

  const r = await fetch("/api/admin/payment-reminders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token
    },
    body: JSON.stringify(input)
  });

  if (r.status === 409) {
    throw Error("Settings changed. Close and reopen this window.");
  }

  if (!r.ok) throw Error("Unable to access reminder settings.");

  return (await r.json()).data;
}

export default function PaymentReminderSettings({ business, onClose }) {
  const [settings, setSettings] = useState(null);
  const [history, setHistory] = useState([]);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    request({ action: "get", businessId: business.id })
      .then(data => {
        if (!active) return;
        setSettings(data.settings);
        setHistory(data.history || []);
      })
      .catch(error => {
        if (active) setMessage(error.message);
      });

    return () => { active = false; };
  }, [business.id]);

  function change(key, value) {
    setSettings(s => ({ ...s, [key]: value }));
    setConfirmed(false);
    setMessage("");
  }

  async function save(e) {
    e.preventDefault();

    if (!settings || saving) return;

    if (settings.enabled && (
      !confirmed || !settings.consent_source?.trim() ||
      !/^\+[1-9]\d{7,14}$/.test(settings.phone || "")
    )) {
      setMessage("Valid WhatsApp number and confirmed consent required.");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const revision = await request({
        action: "save",
        businessId: business.id,
        expectedRevision: settings.revision,
        enabled: settings.enabled,
        phone: settings.enabled ? settings.phone : null,
        lang: settings.lang,
        consentSource: settings.enabled ? settings.consent_source : null,
        consentConfirmed: confirmed
      });

      setSettings(s => ({
        ...s, revision,
        phone: s.enabled ? s.phone : null,
        consent_source: s.enabled ? s.consent_source : null
      }));

      setConfirmed(false);
      setMessage("Settings saved. No message sent.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  }

  const statuses = {
    claimed: "Pending / review required",
    accepted: "Accepted by Twilio",
    uncertain: "Delivery uncertain",
    skipped: "Skipped"
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <section role="dialog" aria-modal="true"
        aria-labelledby="payment-reminder-title"
        className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex justify-between items-start gap-4">
          <div>
            <h2 id="payment-reminder-title" className="text-xl font-bold">
              Payment Reminders
            </h2>
            <p className="text-gray-600">{business.name}</p>
          </div>
          <button type="button" disabled={saving} onClick={onClose}
            className="border rounded-lg px-3 py-2">Close</button>
        </div>

        {settings && (
          <form onSubmit={save} className="space-y-4">
            <fieldset disabled={saving} className="space-y-4">
              <label className="flex gap-3 items-center font-semibold">
                <input type="checkbox" checked={settings.enabled}
                  onChange={e => change("enabled", e.target.checked)} />
                Enable WhatsApp payment reminders
              </label>

              <p className="text-sm text-gray-600">
                One day before the monthly renewal, at 10 AM local time.
              </p>

              {settings.enabled && (
                <>
                  <label className="block text-sm font-semibold">
                    Authorized WhatsApp billing phone
                    <input type="tel" required maxLength={16}
                      placeholder="+18095550100"
                      value={settings.phone || ""}
                      onChange={e => change("phone", e.target.value)}
                      className="block w-full border rounded-lg p-3 mt-1" />
                  </label>

                  <label className="block text-sm font-semibold">
                    Reminder language
                    <select value={settings.lang}
                      onChange={e => change("lang", e.target.value)}
                      className="block w-full border rounded-lg p-3 mt-1">
                      <option value="es">Spanish</option>
                      <option value="en">English</option>
                    </select>
                  </label>

                  <label className="block text-sm font-semibold">
                    Consent reference
                    <input required maxLength={250}
                      placeholder="Consent method and date"
                      value={settings.consent_source || ""}
                      onChange={e => change("consent_source", e.target.value)}
                      className="block w-full border rounded-lg p-3 mt-1" />
                  </label>

                  <label className="flex items-start gap-3 text-sm">
                    <input type="checkbox" checked={confirmed}
                      onChange={e => setConfirmed(e.target.checked)} />
                    I confirm this contact agreed to receive billing reminders.
                  </label>
                </>
              )}
            </fieldset>

            <button type="submit" disabled={saving}
              className="bg-black text-white rounded-lg px-5 py-3 font-bold disabled:opacity-50">
              {saving ? "Saving..." : "Save reminder settings"}
            </button>
          </form>
        )}

        {!settings && !message && <p>Loading settings...</p>}

        {message && <p role="status" className="text-sm font-semibold">{message}</p>}

        {settings && (
          <div className="border-t pt-4">
            <h3 className="font-bold mb-3">Reminder history</h3>
            {history.length === 0 && (
              <p className="text-sm text-gray-500">No reminders recorded.</p>
            )}
            {history.map((row, i) => (
              <div key={i} className="border-b py-2 text-sm">
                <p className="font-semibold">{row.due_date} - RD${row.amount}</p>
                <p>{statuses[row.status] || "Review required"}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
