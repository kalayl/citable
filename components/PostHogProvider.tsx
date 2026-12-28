"use client";
import { useState, useEffect } from "react";
import posthog from "posthog-js";
export default function PostHogProvider({ children }: { children: React.ReactNode }) {
  const [consent, setConsent] = useState<string | null | undefined>(undefined);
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
  if (consent === undefined) return <>{children}</>;
  return <>{children}{consent === null
    ? <aside className="analytics-consent" aria-label="Analytics choice"><p>Can we count anonymous visits? This leaves out the sites you check. <a href="/privacy">Privacy</a></p>
        <div><button type="button" onClick={() => choose("yes")}>Allow</button><button type="button" onClick={() => choose("no")}>No thanks</button></div></aside>
    : <p className="analytics-choice page-frame">Anonymous visit counting is {consent === "yes" ? "on" : "off"}. <button type="button" onClick={() => choose(consent === "yes" ? "no" : "yes")}>Turn {consent === "yes" ? "off" : "on"}</button></p>}</>;
}
