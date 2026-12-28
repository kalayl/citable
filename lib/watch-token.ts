/** Private links. A link holds an id and a signature, so nothing that opens a watched site is stored anywhere. */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type Purpose = "open" | "stop" | `confirm:${string}` | "visits";
function key(): Buffer {
  const secret = process.env.AUTH_SECRET || process.env.POSTGRES_URL || process.env.DATABASE_URL;
  if (!secret) throw new Error("No secret to sign links with");
  return createHash("sha256").update(`llmscore-watch-links:${secret}`).digest();
}
const signature = (id: string, purpose: Purpose) => createHmac("sha256", key()).update(`${purpose}\n${id}`).digest("base64url").slice(0, 32);

export const newId = () => randomBytes(12).toString("base64url");
export const makeToken = (id: string, purpose: Purpose) => `${id}.${signature(id, purpose)}`;
export const idOf = (token: string) => /^([\w-]{16})\.[\w-]{32}$/.exec(token)?.[1] ?? null;
/** The id, when the token was signed by us for this purpose. */
export function readToken(token: string | null | undefined, purpose: Purpose): string | null {
  const id = idOf(token ?? "");
  if (!id) return null;
  const given = Buffer.from(token!.split(".")[1]), wanted = Buffer.from(signature(id, purpose));
  return given.length === wanted.length && timingSafeEqual(given, wanted) ? id : null;
}
export const addressHash = (email: string) => createHmac("sha256", key()).update(email.toLowerCase()).digest("hex");
