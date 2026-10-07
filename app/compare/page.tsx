"use client";

import { useState } from "react";
import Link from "next/link";
import { LogoMark } from "@/components/Logo";

type Issue = {
  severity: "critical" | "warning" | "pass";
  message: string;
  fix: string;
  locked?: boolean;
};

type CategoryResult = {
  name: string;
  key?: string;
  score: number;
  issues: Issue[];
};

type AuditResult = {
  domain: string;
  url: string;
  overallScore: number;
  categories: CategoryResult[];
  crawledAt: string;
  pagesCrawled?: number;
};

type Delta = {
  category: string;
  youScore: number;
  themScore: number;
  diff: number;
};

type CompareResponse = {
  you: AuditResult;
  them: AuditResult;
  deltas: Delta[];
};

function Gauge({ score, domain, label }: { score: number; domain: string; label: string }) {
  return (
    <div className="flex flex-col items-center">
      <svg width="130" height="130" viewBox="0 0 120 120" aria-hidden="true">
        <circle
          cx="60" cy="60" r="52" fill="none"
          stroke="#E0D6C2" strokeWidth="3" strokeDasharray="4 5"
        />
        <circle
          cx="60" cy="60" r="52" fill="none"
          stroke={score >= 80 ? "#55724E" : score >= 60 ? "#D4A437" : "#AD4231"}
          strokeWidth="4" strokeLinecap="round"
          strokeDasharray={`${(score / 100) * 2 * Math.PI * 52} ${2 * Math.PI * 52}`}
          transform="rotate(-90 60 60)"
        />
        <text x="60" y="58" textAnchor="middle" className="fill-gray-900"
          fontSize="30" fontWeight="600" fontFamily="var(--font-sans)">
          {score}
        </text>
        <text x="60" y="78" textAnchor="middle" className="fill-gray-400"
          fontSize="12" fontFamily="var(--font-hand)">
          of 100
        </text>
      </svg>
      <p className="mt-2 font-hand text-base text-gray-600">{label}</p>
      <p className="font-mono text-xs text-gray-400">{domain}</p>
    </div>
  );
}

function UrlInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="flex-1">
      <p className="mb-1.5 font-hand text-sm text-gray-500">{label}</p>
      <div className="sketch-border flex items-center gap-2 bg-white px-3 py-2.5 transition focus-within:border-accent-500">
        <span className="text-sm text-gray-400">https://</span>
        <input
          type="text"
          inputMode="url"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          className="w-full bg-transparent text-sm text-gray-900 placeholder-gray-400 outline-none"
        />
      </div>
    </div>
  );
}

export default function ComparePage() {
  const [you, setYou] = useState("");
  const [them, setThem] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [data, setData] = useState<CompareResponse | null>(null);
  const [error, setError] = useState("");

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (!you.trim() || !them.trim()) return;
    setState("loading");
    setError("");
    setData(null);

    try {
      const res = await fetch("/api/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ you: you.trim(), them: them.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Comparison failed (${res.status})`);
      }
      const json: CompareResponse = await res.json();
      setData(json);
      setState("done");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Comparison failed");
      setState("error");
    }
  }

  const overallDiff = data ? data.you.overallScore - data.them.overallScore : 0;

  return (
    <main>
      <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-6">
        <Link href="/" className="flex items-center gap-2.5">
          <LogoMark size={20} />
          <span className="font-sans text-base font-extrabold tracking-tight text-gray-900">
            LLM<span className="text-accent-600">Score</span>
          </span>
        </Link>
      </div>

      <section className="mx-auto max-w-4xl px-6 pb-24">
        <div className="text-center">
          <span className="inline-block rounded-full border border-accent-100 bg-accent-50 px-4 py-1.5 text-[12.5px] font-semibold text-accent-600">
            Head-to-head
          </span>
          <h1 className="mt-6 font-sans text-4xl font-extrabold tracking-tight text-gray-900 sm:text-5xl">
            Who does AI search
            <br />
            <span className="text-accent-600">understand better?</span>
          </h1>
          <p className="mx-auto mt-4 max-w-lg text-lg leading-relaxed text-gray-500">
            Enter your site and a competitor&apos;s. We audit both and show you
            exactly where you win and lose.
          </p>
        </div>

        <form
          onSubmit={run}
          className="sketch-card mt-10 flex flex-col gap-4 p-5 sm:flex-row sm:items-end"
        >
          <UrlInput label="your site" value={you} onChange={setYou} placeholder="yourdomain.com" />
          <p className="hidden pb-3 font-hand text-lg text-gray-400 sm:block">vs</p>
          <UrlInput label="competitor" value={them} onChange={setThem} placeholder="competitor.com" />
          <button
            type="submit"
            disabled={state === "loading"}
            className="sketch-btn bg-accent-600 px-6 py-3 text-sm font-medium text-white disabled:opacity-60"
          >
            {state === "loading" ? "Comparing…" : "Compare"}
          </button>
        </form>

        {state === "loading" && (
          <div className="sketch-card mt-8 p-6">
            <div className="flex items-center justify-around gap-4 max-sm:flex-col">
              {[you, them].map((u, i) => (
                <div key={i} className="flex items-center gap-3 text-sm text-gray-500">
                  <span className="h-2 w-2 animate-pulse-soft rounded-full bg-accent-500" />
                  Auditing {u.replace(/^https?:\/\//, "")}…
                </div>
              ))}
            </div>
            <div className="ink-bar mx-auto mt-4 h-1.5 max-w-md overflow-hidden bg-gray-100">
              <div className="ink-bar h-full w-1/3 animate-pulse-soft bg-accent-100" />
            </div>
          </div>
        )}

        {state === "error" && (
          <div className="sketch-card mt-8 p-6">
            <p className="text-sm text-gray-700">
              <span className="font-medium text-red-500">Comparison failed:</span>{" "}
              {error}
            </p>
            <p className="mt-2 text-xs text-gray-400">
              Check both URLs are correct and publicly accessible, then try again.
            </p>
          </div>
        )}

        {state === "done" && data && (
          <div className="mt-8 space-y-8">
            {/* Dual gauges */}
            <div className="sketch-card p-6">
              <div className="flex items-start justify-around gap-6 max-sm:flex-col max-sm:items-center">
                <Gauge
                  score={data.you.overallScore}
                  domain={data.you.domain}
                  label="you"
                />
                <div className="text-center max-sm:mt-2">
                  <p className="font-hand text-xl text-gray-400">vs</p>
                  <p
                    className={`mt-1 font-serif text-3xl font-semibold tabular-nums ${
                      overallDiff > 0
                        ? "text-emerald-600"
                        : overallDiff < 0
                          ? "text-red-500"
                          : "text-gray-500"
                    }`}
                  >
                    {overallDiff > 0 ? "+" : ""}
                    {overallDiff}
                  </p>
                  <p className="mt-1 text-xs text-gray-400">overall delta</p>
                </div>
                <Gauge
                  score={data.them.overallScore}
                  domain={data.them.domain}
                  label="competitor"
                />
              </div>
              <div className="mt-6 border-t border-gray-200 pt-4 text-center">
                <p className="font-hand text-lg text-accent-600">
                  {overallDiff > 0
                    ? `You lead by ${overallDiff} points — protect the gap.`
                    : overallDiff < 0
                      ? `They lead by ${-overallDiff} points — start with the red categories below.`
                      : "Dead even — the first fix breaks the tie."}
                </p>
                <div className="mt-3 flex flex-col justify-center gap-2 sm:flex-row">
                  <Link
                    href={`/report/${data.you.domain}`}
                    className="sketch-btn bg-accent-600 px-5 py-2.5 text-sm font-medium text-white"
                  >
                    Audit {data.you.domain} in full
                  </Link>
                  <Link
                    href={`/report/${data.them.domain}`}
                    className="sketch-btn border border-gray-300 bg-white px-5 py-2.5 text-sm font-medium text-gray-700"
                  >
                    Audit {data.them.domain} in full
                  </Link>
                </div>
              </div>
            </div>

            {/* Per-category comparison */}
            <div className="sketch-card p-6">
              <p className="font-hand text-base text-accent-600">
                Category by category
              </p>
              <p className="mt-1 text-xs text-gray-400">
                <span className="font-medium text-emerald-600">you win</span>
                {" · "}
                <span className="font-medium text-red-500">they win</span>
                {" · "}sorted by biggest gap first
              </p>
              <div className="mt-5 space-y-5">
                {data.deltas.map((d, i) => {
                  const youWin = d.diff > 0;
                  const tie = d.diff === 0;
                  const rowTone = tie
                    ? "text-gray-500"
                    : youWin
                      ? "text-emerald-600"
                      : "text-red-500";
                  return (
                    <div key={d.category}>
                      <div className="flex items-baseline justify-between text-sm">
                        <span className="font-medium text-gray-700">{d.category}</span>
                        <span className={`font-mono tabular-nums font-medium ${rowTone}`}>
                          {tie ? "even" : youWin ? "▲" : "▼"}{" "}
                          {tie ? "" : `${Math.abs(d.diff)}`}
                          <span className="ml-2 text-gray-400">
                            {d.youScore} vs {d.themScore}
                          </span>
                        </span>
                      </div>
                      {/* dual bars */}
                      <div className="mt-1.5 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="w-10 shrink-0 font-hand text-[11px] text-gray-400">you</span>
                          <div className="ink-bar h-1.5 flex-1 overflow-hidden bg-gray-100">
                            <div
                              className={`ink-bar h-full origin-left animate-bar-grow ${
                                d.youScore >= 80
                                  ? "bg-emerald-600"
                                  : d.youScore >= 60
                                    ? "bg-amber-400"
                                    : "bg-red-500"
                              }`}
                              style={{ width: `${d.youScore}%`, animationDelay: `${i * 70}ms` }}
                            />
                          </div>
                          <span className="w-7 shrink-0 text-right font-mono text-[11px] tabular-nums text-gray-500">
                            {d.youScore}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-10 shrink-0 font-hand text-[11px] text-gray-400">them</span>
                          <div className="ink-bar h-1.5 flex-1 overflow-hidden bg-gray-100">
                            <div
                              className="ink-bar h-full origin-left animate-bar-grow bg-gray-400"
                              style={{ width: `${d.themScore}%`, animationDelay: `${i * 70 + 35}ms` }}
                            />
                          </div>
                          <span className="w-7 shrink-0 text-right font-mono text-[11px] tabular-nums text-gray-500">
                            {d.themScore}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
