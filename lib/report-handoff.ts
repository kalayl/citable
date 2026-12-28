import type { Report } from "./report";
/** Passes a finished check from the form to the report page, so the same site isn't read twice. */
const KEY = "llmscore:report", MAX_AGE = 10 * 60 * 1000;
export function handReport(report: Report) { try { sessionStorage.setItem(KEY, JSON.stringify(report)); } catch { /* storage can be off */ } }
export function takeReport(domain: string): Report | null {
  try {
    const report = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Report | null;
    return report?.domain === domain.toLowerCase() && Date.now() - Date.parse(report.crawledAt) < MAX_AGE ? report : null;
  } catch { return null; }
}
