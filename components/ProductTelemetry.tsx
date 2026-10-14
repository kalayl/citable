"use client";
import { useEffect } from "react";
import { useSession } from "next-auth/react";
export function emitProductEvent(event: string) { window.dispatchEvent(new CustomEvent("llmscore-product-event", { detail: { event } })); }
export default function ProductTelemetry() {
  const { status } = useSession();
  useEffect(() => {
    function send(event: string) {
      if (localStorage.getItem("llmscore_analytics_consent") !== "yes") return;
      let sessionId = localStorage.getItem("llmscore_analytics_id");
      if (!sessionId) { sessionId = crypto.randomUUID(); localStorage.setItem("llmscore_analytics_id", sessionId); }
      const params = new URLSearchParams(window.location.search), attribution: Record<string, string> = {};
      for (const [key, query] of [["source", "utm_source"], ["campaign", "utm_campaign"]]) {
        const val = params.get(query); if (val && /^[a-zA-Z0-9_-]{1,80}$/.test(val)) attribution[key] = val;
      }
      void fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ consent: true, sessionId, event, attribution }) }).catch(() => {});
    }
    function listener(e: Event) { send((e as CustomEvent).detail.event); }
    window.addEventListener("llmscore-product-event", listener);
    if (status === "authenticated") send("account_seen");
    if (localStorage.getItem("llmscore_analytics_consent") === "yes") {
      if (localStorage.getItem("llmscore_last_visit")) send("return_visit");
      localStorage.setItem("llmscore_last_visit", new Date().toISOString());
    }
    return () => window.removeEventListener("llmscore-product-event", listener);
  }, [status]);
  return null;
}
