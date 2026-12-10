import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ApplicantEditor } from "@/components/admin/applicant-editor";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { rosterCohorts } from "@/lib/services/roster";
import { requireRole } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Record an application" };

export default async function NewApplicationPage() {
  await requireRole("admin", "super_admin");
  const cohorts = await rosterCohorts();

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/admin/applications"
          className="press inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:text-heading"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          Back to the queue
        </Link>
        <h1 className="mt-2 text-[1.5rem] leading-tight">Record an application</h1>
        <p className="mt-1 max-w-[64ch] text-[13px] text-muted-foreground">
          For a paper or telephone application. It joins the same queue as the public form, so reviewing,
          tracking and admission work exactly the same way.
        </p>
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4">
          <CardTitle>Applicant and answers</CardTitle>
        </CardHeader>
        <ApplicantEditor cohorts={cohorts} />
      </Card>
    </div>
  );
}
