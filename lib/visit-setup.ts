/** What to copy so a site's AI visits reach its private page. Safe to load in the browser. */
import { VISITORS } from "./visits";
const NAMES = VISITORS.map(v => v.token).join("|");
export const workerCode = (address: string) => `// Tells LLMScore about visits that use an AI crawler's name. Nothing about other visitors is sent.
const NAMES = /${NAMES}/i;

export default {
  async fetch(request, env, ctx) {
    const response = await fetch(request);
    const userAgent = request.headers.get("user-agent") || "";
    if (NAMES.test(userAgent)) {
      const url = new URL(request.url);
      ctx.waitUntil(fetch("${address}", {
        method: "POST",
        body: JSON.stringify({ userAgent, host: url.host, path: url.pathname, status: response.status,
          ip: request.headers.get("cf-connecting-ip"), at: new Date().toISOString() }),
      }).catch(() => {}));
    }
    return response;
  },
};
`;
/** Yesterday's log, once a night. The usual log rotation has just renamed it. */
export const cronLine = (address: string) => `30 6 * * * grep -hiE '${NAMES}' /var/log/nginx/access.log.1 | curl -s --data-binary @- '${address}'`;
