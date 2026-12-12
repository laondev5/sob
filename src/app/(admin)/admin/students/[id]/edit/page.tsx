import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StudentEditor } from "@/components/admin/student-editor";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { rosterCohorts, studentRecord } from "@/lib/services/roster";
import { requireRole } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit student" };

export default async function EditStudentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin", "super_admin");
  const { id } = await params;
  const [record, cohorts] = await Promise.all([studentRecord(id), rosterCohorts()]);
  if (!record) notFound();

  const { student } = record;

  return (
    <div className="space-y-5">
      <div>
        <Link
          href={`/admin/students/${id}`}
          className="press inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:text-heading"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          Back to the student
        </Link>
        <h1 className="mt-2 text-[1.5rem] leading-tight">Edit {student.fullName}</h1>
        <p className="mt-1 max-w-[64ch] text-[13px] text-muted-foreground">
          The identity and enrolment fields. Their attendance, submissions, results and certificate are
          separate records and are not edited from here.
        </p>
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4">
          <CardTitle>Student record</CardTitle>
        </CardHeader>
        <StudentEditor
          userId={id}
          regId={student.regId}
          fullName={student.fullName}
          email={student.email}
          cohortId={student.cohortId ? String(student.cohortId) : ""}
          status={student.status}
          cohorts={cohorts}
        />
      </Card>
    </div>
  );
}
