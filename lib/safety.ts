import { isIP } from "node:net";
import { timingSafeEqual, createHash } from "node:crypto";
export function publicAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 || b === 2)) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0));
  }
  if (isIP(ip) === 6) {
    const [first, second] = ip.split(":").map((h) => parseInt(h || "0", 16));
    return first >= 0x2000 && first <= 0x3fff && first !== 0x2002 && first !== 0x3fff &&
      !(first === 0x2001 && (second <= 0x1ff || second === 0xdb8));
  }
  return false;
}
export function safeUrl(input: string): URL {
  if (typeof input !== "string" || input.length > 2048 || /[\x00-\x20\\]/.test(input)) throw new Error("Invalid URL");
  const u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password ||
      (u.port && u.port !== "80" && u.port !== "443") || !u.hostname.includes(".") ||
      /(^|\.)(localhost|local|internal|test|invalid)$/.test(u.hostname.replace(/\.$/, "")) ||
      (isIP(u.hostname.replace(/^\[|\]$/g, "")) && !publicAddress(u.hostname))) throw new Error("Unsafe URL");
  u.hostname = u.hostname.toLowerCase().replace(/\.$/, "");
  return u;
}
export function cronAuthorized(secret: string | undefined, authorization: string | null): boolean {
  if (!secret || secret.length < 24 || /placeholder/i.test(secret)) return false;
  const a = Buffer.from(authorization || ""), b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function ownerKey(email: string): string {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error("Verified email required");
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}
export function cadence(frequency: string): number {
  if (frequency === "daily") return 86_400_000;
  if (frequency === "weekly") return 7 * 86_400_000;
  throw new Error("Invalid frequency");
}
export function boundedLimit(value: string | null, fallback = 20, max = 100): number {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value)) throw new Error("Invalid limit");
  const n = Number(value); if (n < 1 || n > max) throw new Error("Invalid limit"); return n;
}
