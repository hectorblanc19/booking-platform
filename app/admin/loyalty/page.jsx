"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import LoyaltyAdminView, { copy } from "./LoyaltyAdminView";



async function adminRequest(body) {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session?.access_token) {
    throw Object.assign(Error("Authentication required"), { status: 401 });
  }

  const response = await fetch("/api/admin/loyalty", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + data.session.access_token
    },
    body: JSON.stringify(body),
    cache: "no-store"
  });

  if (!response.ok) {
    throw Object.assign(Error("Request failed"), { status: response.status });
  }

  return response.json();
}

export default function LoyaltyAdmin() {
  const [lang, setLang] = useState("en");
  const [businesses, setBusinesses] = useState(null);
  const [events, setEvents] = useState([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [moreEvents, setMoreEvents] = useState(false);

  const cursor = useRef(0);
  const running = useRef(false);
  const mounted = useRef(false);
  const t = copy[lang];

  const reportError = useCallback((err, mutation = false) => {
    if (!mounted.current) return;

    if (err.status === 401) {
      setBusinesses(null);
      setEvents([]);
      window.location.replace("/admin/login");
      return;
    }

    if (err.status === 403) {
      setBusinesses(null);
      setEvents([]);
      setError("forbidden");
      return;
    }

    setError(
      err.status === 409 ? "conflict" :
        mutation ? "uncertain" : "unavailable"
    );
  }, []);

  const load = useCallback(async () => {
    const result = await adminRequest({ action: "list" });
    if (!mounted.current) return;

    setBusinesses(result.businesses);

    for (let page = 0; page < 5; page++) {
      const result = await adminRequest({
        action: "events",
        afterId: cursor.current,
        limit: 100
      });

      if (!mounted.current) return;

      const incoming = result.events;

      if (incoming.length) {
        cursor.current = incoming[incoming.length - 1].id;

        setEvents(previous => {
          const merged = new Map(
            [...previous, ...incoming].map(event => [event.id, event])
          );
          return [...merged.values()]
            .sort((a, b) => b.id - a.id)
            .slice(0, 50);
        });
      }

      setMoreEvents(incoming.length === 100);
      if (incoming.length < 100) break;
    }
  }, []);

  const refresh = useCallback(async () => {
    if (running.current) return;

    running.current = true;
    setBusy(true);

    try {
      await load();
      if (mounted.current) setError("");
    } catch (err) {
      reportError(err);
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [load, reportError]);

  useEffect(() => {
    mounted.current = true;
    refresh();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 30000);

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      event => {
        if (event === "SIGNED_OUT") {
          setBusinesses(null);
          setEvents([]);
          window.location.replace("/admin/login");
        }
      }
    );

    return () => {
      mounted.current = false;
      window.clearInterval(timer);
      subscription.unsubscribe();
    };
  }, [refresh]);

  async function changeStatus(business) {
    if (running.current || error || business.deletion_status) return;

    const status = business.status === "active" ? "suspended" : "active";
    const message = status === "suspended" ? t.suspendConfirm : t.reactivateConfirm;

    if (!window.confirm(business.name + "\n\n" + message)) return;

    running.current = true;
    setBusy(true);
    setNotice("");

    try {
      await adminRequest({
        action: "set_status",
        businessId: business.id,
        status,
        expectedRevision: business.revision
      });

      if (mounted.current) {
        setNotice("saved");
        setError("");
      }

      await load();
    } catch (err) {
      reportError(err, true);
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }


  return (
    <LoyaltyAdminView
      {...{
        lang, setLang, businesses, events, search, setSearch,
        busy, error, notice, moreEvents, refresh, changeStatus
      }}
    />
  );
}
