import type { Metadata } from "next";
import { Link as LinkIcon, ShieldExclamationPoint } from "lucide-react";
import { ActivationForm } from "@/components/auth/activation-form";
import { inspectInvitation } from "@/lib/services/activation";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Activate your student account",
};

export default async function ActivatePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = "" } = await searchParams;
  const state = await inspectInvitation(token);

  if (state.kind !== "valid") {
    return (
      <div className="rounded-[24px] border border-border bg-surface p-6 shadow-panel">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-danger-soft text-danger">
          <ShieldExclamationPoint className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        </span>
        <h1 className="mt-3 text-[1.4rem] leading-tight">
          {state.kind === "used"
            ? "This link has already been used"
            : state.kind === "expired"
              ? "This activation link has expired"
              : "We do not recognise this link"}
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          {state.kind === "used"
            ? "Your account was set up already. Sign in with the password you chose."
            : "Activation links last fourteen days. Write to the admissions desk and ask for a new one — your place is not affected."}
        </p>
        <a
          href="/sign-in"
          className="press mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast"
        >
          <LinkIcon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          Go to sign in
        </a>
      </div>
    );
  }

  const invitation = state.invitation;
  return (
    <ActivationForm
      token={token}
      name={invitation.name}
      email={invitation.email}
      regId={invitation.regId}
      expiresOn={formatWat(invitation.expiresAt, { day: "numeric", month: "long" })}
    />
  );
}
