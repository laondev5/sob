import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { SignInForm } from "@/components/auth/sign-in-form";
import { safeCallbackUrl } from "@/lib/validation/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl) ?? "/portal";
  // The reset flow ends here rather than signing the person in, because Better Auth
  // issues no session when a password is reset. `?reset=1` is the only proof the form
  // behind them succeeded, and without it a successful reset still reads like a
  // rejected sign-in.
  const justReset = params.reset === "1";

  return (
    <>
      <h1 className="text-[1.75rem] leading-tight">Welcome back</h1>
      <p className="mt-1.5 text-[13px] text-muted-foreground">
        Sign in to your student portal to see classes, assignments and results.
      </p>

      {justReset && (
        <p className="mt-4 flex items-start gap-2 rounded-2xl border border-success/40 bg-success-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-success">
          <CircleCheck className="mt-px h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          Your password was changed. Sign in with the new one — any device you did not use just now is
          signed out.
        </p>
      )}

      <div className="mt-6">
        <SignInForm callbackUrl={callbackUrl} />
      </div>

      <p className="mt-5 text-center text-[12px] text-muted-foreground">
        Programme staff?{" "}
        <Link href="/admin/sign-in" className="font-semibold text-heading underline underline-offset-2">
          Staff sign-in
        </Link>
      </p>
    </>
  );
}
