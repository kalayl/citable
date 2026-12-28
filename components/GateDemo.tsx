"use client";
import { useState } from "react";
import AccessMap, { SEARCHERS } from "./AccessMap";

const WORDS = ["", "One", "Two", "Three", "Four", "Five"];
export default function GateDemo() {
  const [shut, setShut] = useState(["OAI-SearchBot", "PerplexityBot"]);
  const toggle = (token: string) => setShut(now => now.includes(token) ? now.filter(t => t !== token) : [...now, token]);
  return <figure className="demo">
    <figcaption aria-live="polite">{shut.length === 0 ? "Every AI search can get in" : shut.length === SEARCHERS.length ? "No AI search can get in" : `${WORDS[shut.length]} of five can't get in`}</figcaption>
    <AccessMap rows={SEARCHERS.map(s => ({ ...s, access: shut.includes(s.token) ? "blocked" : "allowed" }))} onToggle={toggle} />
    <p className="demo-hint">An example. Tap a gate to open or close it.</p>
  </figure>;
}
