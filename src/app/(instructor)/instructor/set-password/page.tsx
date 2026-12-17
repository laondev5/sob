import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, ShieldExclamationPoint } from "lucide-react";
import { SetPasswordForm } from "@/components/instructor/set-password-form";
import { inspectSetPasswordToken } from "@/lib/services/instructor-password";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Set your password",
  robots: { index: false, follow: false },
};

export default async function InstructorSetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = "" } = await searchParams;
  const state = await inspectSetPasswordToken(token);

  if (state.kind !== "valid") {
    return (
      <div className="mx-auto max-w-md space-y-4 rounded-[24px] border border-border bg-surface p-6 shadow-panel">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-danger-soft text-danger">
          <ShieldExclamationPoint className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        </span>
        <h1 className="text-[1.4rem] leading-tight">
          {state.kind === "expired"
            ? "This link has expired"
            : state.kind === "already_set"
              ? "Password already set"
              : "We cannot use this link"}
        </h1>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {state.kind === "expired"
            ? "This link was valid for 24 hours. Ask the programme office for a new one."
            : state.kind === "already_set"
              ? "A password has already been set for this account. You can sign in directly."
              : "A link like this works once and then stops existing, so this one has either already been used or did not come from us."}
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          {state.kind === "already_set" ? (
            <Link
              href="/instructor/sign-in"
              className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast"
            >
              <KeyRound className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              Sign in
            </Link>
          ) : (
            <Link
              href="/instructor/sign-in"
              className="px-1 text-[13px] font-semibold text-heading hover:underline"
            >
              Back to sign in
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div>
        <h1 className="text-[1.75rem] leading-tight">Set your password</h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          This link was issued by the programme office to set up your instructor account. Pick a password
          you have not used here before — we never ask for a password by email.
        </p>
      </div>
      <SetPasswordForm token={token} />
    </div>
  );
}
