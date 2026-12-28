import { pageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import AuthButtons from "@/components/AuthButtons";
import { authEmailApproved } from "@/lib/auth-email-policy";
import SignInForm from "@/components/SignInForm";

export const metadata = pageMetadata("/signin", "Sign in", "Sign in to LLMScore.", { index: false });

// Read at request time, so turning email sign-in on doesn't need a rebuild.
export const dynamic = "force-dynamic";

export default function SignInPage() {
  return (
    <main className="flex min-h-screen flex-col">
      <div className="flex flex-1 items-center justify-center px-6 pb-20">
        <div className="w-full max-w-sm">
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-gray-900">
            Sign in
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            See your past results, schedules and shared reports.
          </p>

          <div className="sketch-card mt-8 p-6">
            <AuthButtons />

            {authEmailApproved() && <>
              <div className="my-6 flex items-center gap-3">
                <div className="h-px flex-1 bg-gray-200" />
                <span className="text-sm text-gray-500">or</span>
                <div className="h-px flex-1 bg-gray-200" />
              </div>
              <SignInForm />
            </>}
          </div>

          <p className="mt-6 text-center text-xs text-gray-400">
            You don&apos;t need an account to check a website.{" "}
            <Link href="/" className="underline underline-offset-2 hover:text-gray-600">
              Check a site
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
