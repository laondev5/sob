import { ChangePasswordForm } from "@/components/account/change-password-form";
import { PortalShell } from "@/components/portal/shell";
import { SignOutButton } from "@/components/portal/sign-out-button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { recentForBell } from "@/lib/notifications";
import { passwordChangeDue } from "@/lib/services/account";
import { requireTeaching } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function InstructorLayout({ children }: { children: React.ReactNode }) {
  const session = await requireTeaching();
  const [bell, mustChangePassword] = await Promise.all([
    recentForBell(session.user.id),
    passwordChangeDue(session.user.id),
  ]);

  return (
    <PortalShell
      user={{
        name: session.user.name || "Instructor",
        subtitle: session.user.email,
      }}
      contextLabel="Instructor workspace"
      nav="instructor"
      navLabel="Instructor"
      notifications={bell}
      view={{ emptyNote: "Class changes, material updates and student activity arrive here." }}
    >
      {mustChangePassword ? (
        <div className="mx-auto max-w-[34rem]">
          <Card className="p-5">
            <CardHeader className="mb-2">
              <CardTitle>Choose your own password</CardTitle>
            </CardHeader>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Your instructor account was created with a temporary password. Set a password only you
              know to open the instructor workspace.
            </p>
            <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
              Do not know the temporary password? Sign out and choose “Reset your password” on the
              instructor sign-in page to have a one-time link emailed to you.
            </p>
            <div className="mt-4">
              <ChangePasswordForm compact initial />
            </div>
            <div className="mt-4 border-t border-border-soft pt-3">
              <SignOutButton className="press inline-flex h-9 items-center gap-2 rounded-xl border border-border px-3 text-[12px] font-semibold text-heading transition-colors hover:border-danger hover:text-danger" />
            </div>
          </Card>
        </div>
      ) : (
        children
      )}
    </PortalShell>
  );
}
