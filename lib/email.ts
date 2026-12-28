/** Sends our own emails. Off, and says so, when the site has no working email account. */
import { SUPPORT_EMAIL } from "./page-metadata";

export interface Mail { to: string; subject: string; text: string; html: string; /** Repeat sends with the same id are dropped by the email service. */ id: string; stopUrl?: string }
export type Send = (mail: Mail) => Promise<"sent" | "off" | "failed">;
export const FROM = "LLMScore <alerts@llmscore.io>";

export const sendMail: Send = async mail => {
  const key = process.env.RESEND_API_KEY || process.env.AUTH_RESEND_KEY;
  if (!key || /placeholder/i.test(key)) return "off";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": mail.id },
      body: JSON.stringify({ from: FROM, to: [mail.to], reply_to: SUPPORT_EMAIL, subject: mail.subject, text: mail.text, html: mail.html,
        ...(mail.stopUrl ? { headers: { "List-Unsubscribe": `<${mail.stopUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}) }),
    });
    if (res.ok) return "sent";
    // The status and the service's own error name say what to put right, and hold nothing about the reader.
    const said = await res.json().catch(() => ({})), badKey = /api key/i.test(String(said?.message ?? ""));
    const name = String(said?.name ?? "").replace(/[^a-z_]/gi, "").slice(0, 60);
    console.error(`[email] not sent: ${res.status} ${badKey ? "the API key is wrong" : name}`);
    return badKey || [401, 403].includes(res.status) ? "off" : "failed";
  } catch (error) { console.error("[email] not sent:", error instanceof Error ? error.name : "unknown"); return "failed"; }
};

const escape = (text: string) => text.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
export interface Letter { heading: string; lines: string[]; items?: string[]; button: { label: string; url: string }; foot: string[] }
/** One plain layout for every email, with a text version that says the same. */
export function letter({ heading, lines, items = [], button, foot }: Letter): { text: string; html: string } {
  const p = (text: string, style = "") => `<p style="margin:0 0 14px;${style}">${escape(text)}</p>`;
  return {
    text: [heading, "", ...lines, ...(items.length ? ["", ...items.map(i => `- ${i}`)] : []), "", `${button.label}: ${button.url}`, "", ...foot].join("\n"),
    html: `<div style="font:16px/1.55 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#15181a;max-width:560px;margin:0 auto;padding:24px"><h1 style="font-size:22px;line-height:1.3;margin:0 0 16px">${escape(heading)}</h1>${lines.map(l => p(l)).join("")}${items.length ? `<ul style="margin:0 0 18px;padding-left:20px">${items.map(i => `<li style="margin:0 0 8px">${escape(i)}</li>`).join("")}</ul>` : ""}<p style="margin:0 0 22px"><a href="${escape(button.url)}" style="display:inline-block;background:#15181a;color:#ffffff;padding:12px 20px;border-radius:4px;text-decoration:none;font-weight:600">${escape(button.label)}</a></p>${foot.map(l => p(l, "font-size:14px;color:#535c51")).join("")}</div>`,
  };
}
