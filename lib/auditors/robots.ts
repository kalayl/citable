import { CategoryResult, CrawlContext, Issue } from "../types";
import { fetchText } from "../http";
import { finalize } from "./util";

const AI_CRAWLERS = [
  "GPTBot",
  "ChatGPT-User",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-Web",
  "PerplexityBot",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "Bytespider",
  "cohere-ai",
  "Meta-ExternalAgent",
];

type Rule = { agent: string; disallows: string[]; allows: string[] };

function parseRobots(text: string): Rule[] {
  const rules: Rule[] = [];
  let current: Rule[] = [];
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (!lastWasAgent) current = [];
      const rule: Rule = { agent: value, disallows: [], allows: [] };
      rules.push(rule);
      current.push(rule);
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (field === "disallow") current.forEach((r) => r.disallows.push(value));
      if (field === "allow") current.forEach((r) => r.allows.push(value));
    }
  }
  return rules;
}

/** Merge matching groups. Empty Disallow is not an override; equal root Allow wins. Path-specific scope remains unverified. */
function rootBlocked(applicable:Rule[]):boolean {const disallows=applicable.flatMap(r=>r.disallows),allows=applicable.flatMap(r=>r.allows);return disallows.some(value => value === '/' || value === '/*') && !allows.some(value => value === '/' || value === '/*');}
function statusFor(bot: string, rules: Rule[]): "allowed" | "blocked" | "default" {
  const specific = rules.filter((r) => r.agent.toLowerCase() === bot.toLowerCase());
  const applicable = specific.length > 0 ? specific : rules.filter((r) => r.agent === "*");
  if (applicable.length === 0) return "default";
  const blockedAll = rootBlocked(applicable);
  if (blockedAll) return "blocked";
  return specific.length > 0 ? "allowed" : "default";
}

export async function auditRobots(ctx: CrawlContext, read:typeof fetchText=fetchText): Promise<CategoryResult> {
  const issues: Issue[] = [];
  let score = 100;

  const res = await read(`${ctx.baseUrl}/robots.txt`);
  if (!res || ![200,404,410].includes(res.status)) return finalize('AI-crawler robots config','robots',40,[{severity:'warning',optional:true,message:'robots.txt could not be evaluated (transport, access or HTTP failure); permissions and absence are unverified',fix:'Check robots access before claiming permissive defaults.'}]);
  if (res.status !== 200 || !res.text.trim()) {
    return finalize("AI-crawler robots config", "robots", 100, [
      {
        severity: "warning", optional: true,
        message: res.status === 200 ? "robots.txt returned an empty body; effective access policy and owner intent are unverified" : `robots.txt returned ${res.status}; compliant crawlers generally have no file restrictions, but effective access and owner intent are unverified`,
        fix: "",
      },
    ]);
  }

  const rules = parseRobots(res.text);

  if (/<html[\s>]/i.test(res.text.slice(0,500))) return finalize("AI-crawler robots config","robots",0,[{severity:"warning",optional:true,message:"robots.txt returned HTML; crawler permissions are unverified",fix:"Inspect the actual robots response before making access recommendations."}]);

  // Wildcard full block?
  const wildcard = rules.filter((r) => r.agent === "*");
  const wildcardBlocksAll = rootBlocked(wildcard);
  if (wildcardBlocksAll) {
    // Deliberate policy is not a defect deduction.
    issues.push({
      severity: "warning",
      optional: true,
      message: "robots.txt wildcard rule blocks root by default; specific crawler rules may override it",
      fix: "Review intended crawler access and applicable specific rules. Preserve deliberate licensing/privacy restrictions; this observation does not establish AI visibility or require unblocking.",
    });
  }

  const blocked: string[] = [];
  const allowed: string[] = [];
  for (const bot of AI_CRAWLERS) {
    const s = statusFor(bot, rules);
    if (s === "blocked") blocked.push(bot);
    if (s === "allowed") allowed.push(bot);
  }

  const importantBlocked = blocked.filter((b) =>
    ["GPTBot", "ChatGPT-User", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"].includes(b)
  );
  if (importantBlocked.length > 0) {
    // Licensing/privacy intent is unknown.
    issues.push({
      severity: "warning",
      optional: true,
      message: `Major AI-related crawlers simple root-blocking Disallow patterns observed in applicable groups (effective policy unverified): ${importantBlocked.join(", ")}`,
      fix: "Review whether these crawler restrictions match intended licensing/privacy and user-agent policy. Training and user-request retrieval bots serve different purposes; no citation outcome or need to unblock is established.",
    });
  }
  const minorBlocked = blocked.filter((b) => !importantBlocked.includes(b));
  if (minorBlocked.length > 0) {
    issues.push({
      severity: "warning",
      optional: true,
      message: `Other AI-related crawler simple root-blocking patterns observed (effective policy unverified): ${minorBlocked.join(", ")}`,
      fix: "Review whether blocking these crawlers is intentional (Bytespider/CCBot are often blocked deliberately).",
    });
    // No penalty for a policy observation.
  }
  if (blocked.length === 0) {
    issues.push({ severity: "warning", optional: true, message: "No simple root-blocking pattern detected for listed crawlers; wildcard specificity, effective path policy and actual access are unverified", fix: "" });
  }
  if (allowed.length > 0) {
    issues.push({ severity: "warning", optional: true, message: `Specific groups without a detected simple root block observed for: ${allowed.join(", ")}; effective policy and actual access are unverified`, fix: "" });
  }

  // Sitemap directive
  if (!/^sitemap\s*:/im.test(res.text)) {
    // Optional discovery convention, not owner-authorized access advice.
    issues.push({
      severity: "warning",
      optional: true,
      message: "No Sitemap: directive in robots.txt; discovery need is unverified",
      fix: "",
    });
  } else {
    issues.push({ severity: "pass", message: "Sitemap directive present", fix: "" });
  }

  return finalize("AI-crawler robots config", "robots", score, issues);
}
