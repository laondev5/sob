import type { Metadata } from "next";
import { KeyRound, ShieldExclamationPoint } from "lucide-react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { inspectResetToken } from "@/lib/services/password";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false, follow: false },
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = "" } = await searchParams;
  const state = await inspectResetToken(token);

  if (state.kind !== "valid") {
    return (
      <div className="rounded-[24px] border border-border bg-surface p-6 shadow-panel">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-danger-soft text-danger">
          <ShieldExclamationPoint className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        </span>
        <h1 className="mt-3 text-[1.4rem] leading-tight">
          {state.kind === "expired" ? "This reset link has expired" : "We cannot use this link"}
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          {state.kind === "expired"
            ? "Reset links last one hour. Ask for a new one — your account and your password are still exactly as they were."
            : "A link like this works once and then stops existing, so this one has either already been used or did not come from us. Nothing has changed on your account. Request a fresh link if you still need to set a new password."}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <a
            href="/forgot-password"
            className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast"
          >
            <KeyRound className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            Request a new link
          </a>
          <a href="/sign-in" className="px-1 text-[13px] font-semibold text-heading hover:underline">
            Back to sign in
          </a>
        </div>
      </div>
    );
  }

  return (
    <>
      <h1 className="text-[1.75rem] leading-tight">Choose a new password</h1>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
        This link was issued to the account it belongs to. Pick something you have not used here before —
        we never ask for a password by email, so no one from the School will ever request this one.
      </p>
      <div className="mt-6">
        <ResetPasswordForm token={token} />
      </div>
    </>
  );
}
