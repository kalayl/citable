import { pageMetadata } from "@/lib/page-metadata";
import type { Metadata } from "next";
import Link from "next/link";
import AuthButtons from "@/components/AuthButtons";
import SignInForm from "@/components/SignInForm";

export const metadata = pageMetadata("/signin", "Sign in", "Sign in to LLMScore.", { index: false });

export default function SignInPage() {
  return (
    <main className="flex min-h-screen flex-col">
      <div className="flex flex-1 items-center justify-center px-6 pb-20">
        <div className="w-full max-w-sm">
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-gray-900">
            Sign in
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Manage private provider panels, audit history and report sharing.
          </p>

          <div className="sketch-card mt-8 p-6">
            <AuthButtons />

            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-gray-200" />
              <span className="text-xs uppercase tracking-wide text-gray-400">or</span>
              <div className="h-px flex-1 bg-gray-200" />
            </div>

            <SignInForm />
          </div>

          <p className="mt-6 text-center text-xs text-gray-400">
            The readiness preview is free. No account needed.{" "}
            <Link href="/" className="underline underline-offset-2 hover:text-gray-600">
              Run an audit
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
