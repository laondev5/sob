import { KeyRound, ScrollText, ShieldCheck } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ChangePasswordForm } from "@/components/account/change-password-form";
import { SignOutButton } from "@/components/portal/sign-out-button";
import { requireStaff, roleOf } from "@/lib/session";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your account" };

const ROLE_LABEL: Record<string, string> = {
  super_admin: "Super admin",
  admin: "Administrator",
  reviewer: "Reviewer",
};

/**
 * Staff had no way to change their own password: the only route was the bootstrap
 * script on the server, which means a leaked credential could not be rotated by the
 * person who owns it. This page is also the only place a member of staff can see
 * which role their own account carries.
 */
export default async function AdminAccountPage() {
  const session = await requireStaff();
  const role = roleOf(session);
  const actorCount = session.user.email;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.55rem] leading-tight">Your account</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {session.user.name} · {ROLE_LABEL[role] ?? role}
          </p>
        </div>
        <SignOutButton className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-[12.5px] font-semibold text-heading transition-colors hover:border-danger hover:text-danger" />
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Change your password</CardTitle>
          </CardHeader>
          <p className="mb-4 text-[12.5px] leading-relaxed text-muted-foreground">
            Changing it signs out every other device unless you uncheck that. If you have lost the
            current password, use{" "}
            <a href="/forgot-password" className="font-semibold text-accent-strong hover:underline">
              the reset link
            </a>{" "}
            instead — it goes to {actorCount}.
          </p>
          <ChangePasswordForm compact />
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Sign in details</CardTitle>
            </CardHeader>
            <dl className="space-y-3 text-[13px]">
              <div>
                <dt className="text-muted-foreground">Email address</dt>
                <dd className="mt-0.5 break-all font-semibold text-heading">{session.user.email}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Role on this account</dt>
                <dd className="mt-0.5 font-semibold text-heading">{ROLE_LABEL[role] ?? role}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">This session expires</dt>
                <dd className="mt-0.5 font-semibold text-heading">
                  {formatWat(session.session.expiresAt, { day: "numeric", month: "long", year: "numeric" })}
                </dd>
              </div>
            </dl>
          </Card>

          <Card className="p-5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-soft text-accent-strong">
              <KeyRound className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <p className="mt-3 text-[13px] font-semibold text-heading">
              There is no screen that adds staff yet
            </p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
              A reviewer or administrator account is created on the server, and the role on an existing
              account cannot be changed from the portal. Until that screen exists, anyone who needs
              access is a job for whoever runs the deployment — and the change is worth an audit entry.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-[12.5px] font-semibold">
              <a href="/admin/audit" className="inline-flex items-center gap-1.5 text-heading hover:underline">
                <ScrollText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                See what you have changed
              </a>
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <ShieldCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                Sign-in failures never say why
              </span>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
