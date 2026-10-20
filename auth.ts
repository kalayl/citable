import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";
import Resend from "next-auth/providers/resend";
import Credentials from "next-auth/providers/credentials";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { authConfig } from "./auth.config";
import { getDb } from "./db";
import { authEmailApproved } from "./lib/auth-email-policy";
import {
  users,
  accounts,
  authSessions,
  verificationTokens,
} from "./db/schema";
import { verifyPin } from "./lib/pin";

/**
 * NextAuth v5 full configuration (nodejs runtime).
 * GitHub access tokens are kept server-side only and never exposed to the browser session.
 */

const providers = [];

if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
  providers.push(
    GitHub({
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
      authorization: { params: { scope: "read:user user:email" } },
    })
  );
}

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      authorization: { params: { scope: "openid email profile" } },
    })
  );
}

const resendKey = process.env.AUTH_RESEND_KEY || process.env.RESEND_API_KEY;
if (authEmailApproved()) {
  providers.push(
    Resend({
      apiKey: resendKey,
      from: process.env.EMAIL_FROM!,
    })
  );
}

providers.push(
  Credentials({
    id: "pin",
    name: "Email PIN",
    credentials: {
      email: { label: "Email", type: "email" },
      pin: { label: "PIN", type: "text" },
    },
    async authorize(credentials: Record<string, unknown> | undefined) {
      const email = (credentials?.email as string | undefined)?.toLowerCase().trim();
      const pin = (credentials?.pin as string | undefined)?.trim();
      if (!email || !email.includes("@") || !pin || !/^\d{6}$/.test(pin)) {
        return null;
      }
      const result = await verifyPin(email, pin);
      if (result !== "ok") return null;
      return { id: email, email, name: email.split("@")[0] } as any;
    },
  })
);

const db = getDb();

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  ...(db
    ? {
        adapter: DrizzleAdapter(db, {
          usersTable: users,
          accountsTable: accounts,
          sessionsTable: authSessions,
          verificationTokensTable: verificationTokens,
        }),
      }
    : {}),
  session: { strategy: "jwt" },
  providers: providers as any,
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, account, profile, user }) {
      // Store GitHub token in JWT for server-side use only; never expose in session callback.
      if (account?.provider === "github" && account.access_token) {
        token.githubAccessToken = account.access_token;
      }
      if (account?.provider) {
        token.provider = account.provider;
      }
      if (profile?.email) token.email = profile.email;
      if (user?.email) token.email = user.email;
      return token;
    },
    async session({ session, token }) {
      if (token.email) {
        session.user = { ...session.user, email: token.email as string };
      }
      if (token.provider) {
        (session as unknown as Record<string, unknown>).provider = token.provider;
      }
      // Deliberately do NOT expose githubAccessToken to the client session.
      // Server-side code accesses it via auth() which returns the JWT.
      return session;
    },
  },
});
