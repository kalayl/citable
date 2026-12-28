/** Watched sites: set one up, look at it, change it, and check the ones that are due. */
import { runAudit, normalizeUrl } from "./audit";
import { AuditFailure } from "./audit-failure";
import { failureCopy } from "./failure-copy";
import { pinnedFetch } from "./http";
import { letter, sendMail, type Send } from "./email";
import { OPERATOR, SITE_URL } from "./page-metadata";
import type { Report } from "./report";
import { viewMentions, type Mentions } from "./mentions";
import { WatchProblem } from "./watch-problem";
import { trackedVisits, type Tracked } from "./visit-tracking";
import { query, type Row } from "./store";
import { addressHash, makeToken, newId } from "./watch-token";
import { changes, snapshot, type Change, type Snapshot } from "./watch-changes";
import { toReport } from "./verdict";

export type Frequency = "daily" | "weekly";
export { WatchProblem };
const DAY = 86_400_000, HOUR = 3_600_000;
const EVERY: Record<Frequency, number> = { daily: DAY, weekly: 7 * DAY };
const MAX_WATCHES = 3000, MAX_PER_SITE = 25, MAX_LETTERS_A_DAY = 500, KEEP_CHECKS = 60;
export const openLink = (id: string) => `${SITE_URL}/watch#${makeToken(id, "open")}`;
const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
export function cleanEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  if (clean.length > 254 || !EMAIL.test(clean)) throw new WatchProblem("That doesn't look like an email address.");
  return clean;
}

export async function createWatch(site: string, frequency: Frequency): Promise<{ id: string; domain: string }> {
  const norm = normalizeUrl(site);
  if (!norm) throw new WatchProblem("That isn't a public web address. Use one like example.com.");
  const id = newId();
  const made = await query(`INSERT INTO watches(id, domain, frequency) SELECT $1, $2, $3
    WHERE (SELECT count(*) FROM watches) < ${MAX_WATCHES} AND (SELECT count(*) FROM watches WHERE domain = $2) < ${MAX_PER_SITE} RETURNING id`, [id, norm.domain, frequency]);
  if (!made.length) throw new WatchProblem("We can't take on more sites to watch just now. Try again later.", 503);
  return { id, domain: norm.domain };
}

export interface WatchView {
  domain: string; frequency: Frequency; email: string | null; emailConfirmed: boolean; status: string | null; headline: string | null; fixes: number;
  lastRun: string | null; nextRun: string; problem: string | null; since: string;
  /** Where a host can send visits. It can add to this page but not open it. */ visitsAddress: string; visits: Tracked; mentions: Mentions | null;
  checks: { at: string; status: string; headline: string }[]; events: { at: string; changes: Change[]; urgent: boolean; emailed: boolean }[];
}
const iso = (value: unknown) => value ? new Date(value as string).toISOString() : null;
export async function viewWatch(id: string): Promise<WatchView | null> {
  const [row] = await query("UPDATE watches SET seen_at = now() WHERE id = $1 RETURNING *", [id]);
  if (!row) return null;
  const [visits, mentions, checks, events] = await Promise.all([trackedVisits(id, iso(row.visits_at)), viewMentions(id, row.domain, row.mentions, iso(row.ask_at), row.ask_note), query("SELECT at, status, headline FROM watch_checks WHERE watch_id = $1 ORDER BY at DESC LIMIT 30", [id]),
    query("SELECT at, changes, urgent, emailed_at FROM watch_events WHERE watch_id = $1 ORDER BY at DESC LIMIT 20", [id])]);
  const state = row.state as Snapshot | null;
  return { domain: row.domain, frequency: row.frequency, email: row.email, emailConfirmed: !!row.email_confirmed_at, status: state?.status ?? null, headline: state?.headline ?? null, fixes: state?.fixes.length ?? 0,
    lastRun: iso(row.last_run_at), nextRun: iso(row.next_run_at)!, problem: row.last_error, since: iso(row.created_at)!, visits, mentions, visitsAddress: `${SITE_URL}/api/visits/in?key=${makeToken(id, "visits")}`,
    checks: checks.map(c => ({ at: iso(c.at)!, status: c.status, headline: c.headline })), events: events.map(e => ({ at: iso(e.at)!, changes: e.changes, urgent: e.urgent, emailed: !!e.emailed_at })) };
}
export async function setFrequency(id: string, frequency: Frequency) {
  await query("UPDATE watches SET frequency = $2, next_run_at = least(next_run_at, now() + $3 * interval '1 millisecond') WHERE id = $1", [id, frequency, EVERY[frequency]]);
}
export const deleteWatch = (id: string) => query("DELETE FROM watches WHERE id = $1", [id]);
export const removeEmail = (id: string) => query("UPDATE watches SET email = NULL, email_confirmed_at = NULL WHERE id = $1", [id]);

const FOOT = [`Sent by LLMScore, run by ${OPERATOR.name}, ${OPERATOR.address}.`];
/** Asks the address to confirm first, so nobody can sign someone else up. */
export async function setEmail(id: string, address: string, send: Send = sendMail): Promise<"sent" | "off" | "failed" | "confirmed"> {
  const email = cleanEmail(address);
  const [row] = await query("SELECT domain, email, email_confirmed_at FROM watches WHERE id = $1", [id]);
  if (!row) throw new WatchProblem("We can't find that watched site.", 404);
  if (row.email === email && row.email_confirmed_at) return "confirmed";
  const hash = addressHash(email);
  const [recent] = await query("SELECT count(*) FILTER (WHERE address_hash = $1) AS mine, count(*) AS all FROM watch_mail WHERE at > now() - interval '1 day'", [hash]);
  if (Number(recent.mine) >= 3) throw new WatchProblem("We've already sent that address three emails today. Check its inbox and spam folder.", 429);
  if (Number(recent.all) >= MAX_LETTERS_A_DAY) throw new WatchProblem("We can't send more emails today. Try again tomorrow.", 503);
  const link = `${SITE_URL}/watch?confirm#${makeToken(id, `confirm:${email}`)}`;
  const outcome = await send({ to: email, id: `confirm-${id}-${newId()}`, subject: `Confirm alerts for ${row.domain}`,
    ...letter({ heading: `Get alerts about ${row.domain}?`, lines: [`Someone asked LLMScore to email this address if AI search gets shut out of ${row.domain}, a page disappears or a fix comes undone.`], button: { label: "Yes, send me alerts", url: link },
      foot: ["If this wasn't you, ignore this email. We won't send any more unless you confirm.", ...FOOT] }) });
  if (outcome === "off") return outcome;
  await query("INSERT INTO watch_mail(address_hash) VALUES ($1)", [hash]);
  if (outcome === "sent") await query("UPDATE watches SET email = $2, email_confirmed_at = NULL WHERE id = $1", [id, email]);
  return outcome;
}
export const emailOf = async (id: string): Promise<string | null> => (await query("SELECT email FROM watches WHERE id = $1", [id]))[0]?.email ?? null;
export async function confirmEmail(id: string, email: string): Promise<boolean> {
  return (await query("UPDATE watches SET email_confirmed_at = coalesce(email_confirmed_at, now()), seen_at = now() WHERE id = $1 AND email = $2 RETURNING id", [id, email])).length > 0;
}

export interface Tools { audit: (domain: string) => Promise<Report>; missing: (url: string) => Promise<boolean>; send: Send }
export const realTools: Tools = {
  audit: async domain => toReport(await runAudit(`https://${domain}`, { fresh: true })),
  missing: async url => { try { return [404, 410].includes((await pinnedFetch(url, 8000)).status); } catch { return false; } },
  send: sendMail,
};

async function record(row: Row, found: Change[]) {
  if (found.length) await query("INSERT INTO watch_events(id, watch_id, changes, urgent) VALUES ($1, $2, $3::jsonb, $4)", [newId(), row.id, JSON.stringify(found), found.some(c => c.urgent)]);
}
async function checkOne(row: Row, tools: Tools) {
  const before = row.state as Snapshot | null;
  let report: Report;
  try { report = await tools.audit(row.domain); }
  catch (error) {
    const fails = Number(row.fail_count) + 1;
    const said = error instanceof AuditFailure ? failureCopy({ failure: error.failure }, 502, row.domain).title : `The check of ${row.domain} didn't finish`;
    // One bad moment isn't news. It's tried again in an hour, and only a second failure is reported.
    if (fails === 2 && before && error instanceof AuditFailure) await record(row, [{ id: "unreadable", kind: "worse", text: `${said}, twice in a row`, urgent: true, pages: [] }]);
    if (fails >= 2) await query("INSERT INTO watch_checks(watch_id, status, headline) VALUES ($1, 'unknown', $2)", [row.id, said]);
    await query("UPDATE watches SET fail_count = $2, last_error = $3, last_run_at = now(), lease_until = NULL, next_run_at = now() + $4 * interval '1 millisecond' WHERE id = $1",
      [row.id, fails, said, fails < 2 ? HOUR : EVERY[row.frequency as Frequency]]);
    return;
  }
  let after = snapshot(report, before), found: Change[] = [];
  if (before) {
    const left = before.pages.filter(url => !after.pages.includes(url)).slice(0, 5);
    const missing = (await Promise.all(left.map(async url => await tools.missing(url) ? url : null))).filter((u): u is string => !!u);
    found = changes(before, after, missing);
    // Bad news is checked twice before anyone hears it.
    if (found.some(c => c.urgent)) {
      const second = snapshot(await tools.audit(row.domain).catch(() => report), before);
      const same = new Set(changes(before, second, missing).map(c => c.id));
      const held = found.filter(c => c.kind === "better" || same.has(c.id));
      if (held.length < found.length) { after = second; found = changes(before, second, missing).filter(c => c.kind === "better" || held.some(h => h.id === c.id)); }
    }
  }
  if (Number(row.fail_count) >= 2) found.push({ id: "readable", kind: "better", text: "We can read the site again", urgent: false, pages: [] });
  await record(row, found);
  await query("INSERT INTO watch_checks(watch_id, status, headline) VALUES ($1, $2, $3)", [row.id, after.status, after.headline]);
  await query("DELETE FROM watch_checks WHERE watch_id = $1 AND at < (SELECT at FROM watch_checks WHERE watch_id = $1 ORDER BY at DESC OFFSET $2 LIMIT 1)", [row.id, KEEP_CHECKS - 1]);
  await query("UPDATE watches SET state = $2::jsonb, fail_count = 0, last_error = NULL, last_run_at = now(), lease_until = NULL, next_run_at = now() + $3 * interval '1 millisecond' WHERE id = $1",
    [row.id, JSON.stringify(after), EVERY[row.frequency as Frequency]]);
}

/** Sent apart from the check, so an email that fails is tried again without checking the site again. */
export async function sendAlerts(send: Send): Promise<number> {
  const due = await query(`UPDATE watch_events e SET email_tries = email_tries + 1 FROM watches w WHERE w.id = e.watch_id AND e.id IN (
      SELECT ev.id FROM watch_events ev JOIN watches wa ON wa.id = ev.watch_id WHERE ev.urgent AND ev.emailed_at IS NULL AND ev.email_tries < 5 AND ev.at > now() - interval '2 days' AND wa.email_confirmed_at IS NOT NULL AND ev.at > wa.email_confirmed_at
      ORDER BY ev.at LIMIT 20 FOR UPDATE OF ev SKIP LOCKED) RETURNING e.id, e.changes, w.id AS watch_id, w.domain, w.email`);
  let sent = 0;
  for (const row of due) {
    const all = row.changes as Change[], worse = all.filter(c => c.kind === "worse"), stopUrl = `${SITE_URL}/api/watch/stop?t=${makeToken(row.watch_id, "stop")}`;
    const first = worse.find(c => c.urgent)!;
    const outcome = await send({ to: row.email, id: `alert-${row.id}`, stopUrl, subject: `${row.domain}: ${first.text}`,
      ...letter({ heading: `Something changed on ${row.domain}`, lines: [worse.every(c => c.id.startsWith("real-refused-")) ? "Your own visits show this:" : worse.length === 1 ? "We checked twice, and this is new since last time:" : "We checked twice, and these are new since last time:"],
        items: worse.map(c => c.text + (c.pages.length ? `: ${c.pages.join(", ")}` : "")), button: { label: "See what changed and how to fix it", url: openLink(row.watch_id) }, foot: [`To stop these emails: ${stopUrl}`, ...FOOT] }) });
    if (outcome === "sent") { sent++; await query("UPDATE watch_events SET emailed_at = now() WHERE id = $1", [row.id]); }
  }
  return sent;
}

/** Checks up to five sites that are due. Safe to call at any time and by anyone: only due work is done, and never twice. */
export async function runDue(tools: Tools = realTools, only?: string): Promise<{ checked: number; sent: number }> {
  // A site nobody has looked at or confirmed an email for in 60 days is dropped.
  if (!only) await query("DELETE FROM watches WHERE email_confirmed_at IS NULL AND seen_at < now() - interval '60 days' AND coalesce(visits_at, 'epoch') < now() - interval '60 days'");
  const due = await query(`UPDATE watches SET lease_until = now() + interval '5 minutes' WHERE id IN (
      SELECT id FROM watches WHERE next_run_at <= now() AND (lease_until IS NULL OR lease_until < now()) ${only ? "AND id = $1" : ""} ORDER BY next_run_at LIMIT 5 FOR UPDATE SKIP LOCKED) RETURNING *`, only ? [only] : []);
  await Promise.all(due.map(row => checkOne(row, tools).catch(error => console.error("[watch] check failed:", error instanceof Error ? error.name : "unknown"))));
  return { checked: due.length, sent: await sendAlerts(tools.send) };
}
/** Asks for a check now. False when the last one was under five minutes ago. */
export async function checkSoon(id: string): Promise<boolean> {
  return (await query("UPDATE watches SET next_run_at = now() WHERE id = $1 AND (last_run_at IS NULL OR last_run_at < now() - interval '5 minutes') RETURNING id", [id])).length > 0;
}
