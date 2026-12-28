import { after } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getCachedAudit, runAudit } from "@/lib/audit";
import { checkAddresses } from "@/lib/address-lists";
import { createMcpServer } from "@/lib/mcp";
import { testServerAccess } from "@/lib/server-access";
import { askSites } from "@/lib/questions";
import { checkRelease } from "@/lib/release-check";
import { askDue, track } from "@/lib/mentions";
import { openPage, searchPages } from "@/lib/site-reading";
import { createWatch, openLink, runDue, setEmail, viewWatch, WatchProblem } from "@/lib/watch";
import { readToken } from "@/lib/watch-token";
import { checkRateLimit, getClientIp } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Hosted assistants share a few addresses between many people, so they get more room than one browser does. */
const CHECKS_PER_MINUTE = 40;
// The server is public and uses no sign-in or cookies, so any web client may call it. Watched sites open only with their private link.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, accept, authorization, mcp-protocol-version, mcp-session-id, last-event-id", "Access-Control-Expose-Headers": "mcp-session-id, mcp-protocol-version" };
const withCors = (res: Response) => { for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v); res.headers.set("Cache-Control", "no-store"); return res; };

export async function POST(req: Request) {
  const server = createMcpServer({ audit: runAudit, cached: getCachedAudit, admit: () => checkRateLimit(getClientIp(req), false, { bucket: "mcp", max: CHECKS_PER_MINUTE }),
    open: openPage, server: testServerAccess, search: searchPages, addresses: checkAddresses, questions: input => askSites(input), release: input => checkRelease(input),
    watch: async (site, frequency, address) => {
      const { id, domain } = await createWatch(site, frequency);
      const email = address ? await setEmail(id, address).catch(error => { if (error instanceof WatchProblem) return error.message; throw error; }) : null;
      after(() => runDue(undefined, id));
      return { link: openLink(id), domain, email };
    },
    track: async (link, input) => {
      const id = readToken(link.trim().split("#").at(-1), "open"); if (!id) return false;
      await track(id, input, null); after(() => askDue(undefined, id)); return true;
    },
    watched: async link => { const id = readToken(link.trim().split("#").at(-1), "open"); return id ? viewWatch(id) : null; } });
  // No sessions: every request stands alone, so any instance can answer it.
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 1_000_000 });
  try {
    await server.connect(transport);
    const res = await transport.handleRequest(req);
    return withCors(new Response(res.body, { status: res.status, headers: res.headers }));
  } catch (error) {
    console.error("[mcp] request failed:", error);
    return withCors(Response.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error" } }, { status: 500 }));
  } finally { await server.close().catch(() => {}); }
}
/** People who open the address in a browser get the page that explains it. */
export function GET(req: Request) {
  if (req.headers.get("accept")?.includes("text/html")) return Response.redirect(new URL("/connect", req.url), 307);
  return withCors(new Response(null, { status: 405, headers: { Allow: "POST, OPTIONS" } }));
}
export const DELETE = () => withCors(new Response(null, { status: 405, headers: { Allow: "POST, OPTIONS" } }));
export const OPTIONS = () => withCors(new Response(null, { status: 204 }));
