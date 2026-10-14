"use client";
import { useState, useEffect } from "react";
import posthog from "posthog-js";
export default function PostHogProvider({ children }: { children: React.ReactNode }) {
  const [consent, setConsent] = useState<string | null>(null);
  useEffect(() => { setConsent(localStorage.getItem("llmscore_analytics_consent")); }, []);
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    if (consent !== "yes" || !key || /placeholder/i.test(key)) return;
    posthog.init(key, { api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com", autocapture: false, capture_pageview: false,
      capture_pageleave: false, disable_session_recording: true, persistence: "memory", person_profiles: "never", opt_out_capturing_by_default: true,
      before_send: (event) => { if (!event) return null; for (const k of Object.keys(event.properties)) if (/url|referrer|email|pathname|host|title|search|initial|session/i.test(k)) delete event.properties[k]; return event; } });
    posthog.opt_in_capturing();
    // Only a consent event, never full page URL, audited domain or private panel.
    posthog.capture("analytics_consent", { consent: true, $current_url: undefined, $referrer: undefined });
  }, [consent]);
  function choose(value: string) { localStorage.setItem("llmscore_analytics_consent", value); setConsent(value); if (value !== "yes") { posthog.opt_out_capturing(); localStorage.removeItem("llmscore_analytics_id"); localStorage.removeItem("llmscore_last_visit"); } }
  return <>{children}<aside className="fixed bottom-3 right-3 max-w-sm bg-white border p-3 rounded text-xs shadow-lg" aria-label="Analytics consent">
    <p>Optional anonymous product analytics. No prompts, audited domains or repository URLs. <a href="/privacy" className="underline">Privacy draft</a></p>
    {consent === "yes" ? <button className="underline mt-2" onClick={() => choose("no")}>Withdraw analytics consent</button> : <><button className="underline mr-4 mt-2" onClick={() => choose("yes")}>Allow</button><button className="underline" onClick={() => choose("no")}>No thanks</button></>}
  </aside></>;
}
