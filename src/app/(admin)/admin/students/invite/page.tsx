import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { StudentInvite } from "@/components/admin/student-editor";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { rosterCohorts } from "@/lib/services/roster";
import { requireRole } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invite a student" };

export default async function InviteStudentPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string }>;
}) {
  await requireRole("admin", "super_admin");
  const [cohorts, params] = await Promise.all([rosterCohorts(), searchParams]);

  // The cohort detail page links here with `?cohort=…` so the form opens on the
  // intake the admin was looking at. An unknown id falls back to the default.
  const requested = params.cohort?.trim() ?? "";
  const defaultCohortId = cohorts.some((row) => row.id === requested) ? requested : undefined;

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/admin/students"
          className="press inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:text-heading"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          Back to the roster
        </Link>
        <h1 className="mt-2 text-[1.5rem] leading-tight">Invite a student</h1>
        <p className="mt-1 max-w-[64ch] text-[13px] text-muted-foreground">
          For a place awarded outside the application queue. The person sets their own password from the
          emailed link; their roster row appears when they do.
        </p>
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4">
          <CardTitle>Who are we inviting?</CardTitle>
        </CardHeader>
        <StudentInvite cohorts={cohorts} defaultCohortId={defaultCohortId} />
      </Card>
    </div>
  );
}
