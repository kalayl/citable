import type { NextRequest } from "next/server";
/** Authentication is verified inside each protected route using Auth.js, never cookie presence.
 * Stripe signatures and cron bearer credentials must reach their route handlers without browser cookies.
 */
export default function middleware(_req: NextRequest) { return; }
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|og.png|robots.txt|sitemap.xml|llms.txt).*)"] };
