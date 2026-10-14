import type { NextAuthConfig } from "next-auth";

/**
 * Minimal config used by middleware (edge runtime).
 * The full config with providers lives in auth.ts.
 * Stripe webhook routes are excluded from auth middleware (signature-verified).
 */
export const authConfig: NextAuthConfig = {
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  session: { strategy: "jwt" },
  pages: { signIn: "/signin" },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const { pathname } = request.nextUrl;
      const isLoggedIn = !!auth?.user;

      // Fully public: landing, signin, audit API, auth API, webhook
      if (
        pathname === "/" ||
        pathname === "/signin" ||
        pathname.startsWith("/api/audit") ||
        pathname.startsWith("/api/auth/") ||
        pathname.startsWith("/api/stripe/webhook")
      ) {
        return true;
      }

      // Protected: fix, credits, stripe checkout/portal, visibility, schedule mutations
      if (
        pathname.startsWith("/api/fix") ||
        pathname.startsWith("/api/credits") ||
        pathname.startsWith("/api/stripe/checkout") ||
        pathname.startsWith("/api/stripe/portal") ||
        pathname.startsWith("/api/visibility") ||
        pathname.startsWith("/api/feedback") ||
        pathname.startsWith("/api/share")
      ) {
        return isLoggedIn;
      }

      return true;
    },
  },
};
