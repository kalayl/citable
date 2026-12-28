import {integrationContext} from './test-integration-context';
import { auth } from "@/auth";
import { ownerKey } from "./safety";
import { ZodError } from "zod";
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function tenant() {
  const test=integrationContext();if(test)return {owner:test.owner,email:test.email};
  const session = await auth(), email = session?.user?.email;
  if (!email) throw new ApiError(401, "Sign in required");
  return { owner: ownerKey(email), email };
}
export async function jsonBody(req: Request): Promise<unknown> {
  const origin = req.headers.get("origin"), trusted = new URL(process.env.AUTH_URL || req.url).origin;
  if (origin && origin !== trusted) throw new ApiError(403, "Cross-origin mutation refused");
  if (!req.headers.get("content-type")?.includes("application/json")) throw new ApiError(415, "JSON required");
  const reader = req.body?.getReader(); if (!reader) throw new ApiError(400, "Body required");
  let size = 0; const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.length; if (size > 16_384) { await reader.cancel(); throw new ApiError(413, "Request too large"); }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new ApiError(400, "Invalid JSON"); }
}
export function apiFailure(error: unknown): Response {
  if (error instanceof ZodError) return Response.json({ error: "Invalid input", issues: error.issues.map((i) => ({ path: i.path, message: i.message })) }, { status: 400 });
  if (error instanceof Error && ["Invalid URL", "Unsafe URL", "Invalid limit", "Invalid frequency"].includes(error.message)) return Response.json({ error: error.message }, { status: 400 });
  if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
  console.error("[api] operation failed", error instanceof Error ? error.name : "unknown");
  return Response.json({ error: "Operation unavailable" }, { status: 503 });
}
