import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ApplicantEditor } from "@/components/admin/applicant-editor";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { findApplication } from "@/lib/services/applications";
import { rosterCohorts } from "@/lib/services/roster";
import { requireRole } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit application" };

export default async function EditApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin", "super_admin");
  const { id } = await params;
  const [application, cohorts] = await Promise.all([findApplication(id), rosterCohorts()]);
  if (!application) notFound();

  const cohortName = cohorts.find((row) => row.id === String(application.cohortId))?.name ?? "Unknown cohort";
  const attachment = (doc: typeof application.olevel) =>
    doc.key
      ? { key: doc.key, filename: doc.filename, mime: doc.mime, bytes: doc.bytes, uploadedAt: doc.uploadedAt.toISOString() }
      : null;

  return (
    <div className="space-y-5">
      <div>
        <Link
          href={`/admin/applications/${id}`}
          className="press inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:text-heading"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          Back to the application
        </Link>
        <h1 className="mt-2 text-[1.5rem] leading-tight">Edit {application.fullName}&rsquo;s application</h1>
        <p className="mt-1 max-w-[64ch] text-[13px] text-muted-foreground">
          Corrections to what was submitted. The admission decision is recorded separately on the application
          itself.
        </p>
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4">
          <CardTitle>Applicant and answers</CardTitle>
        </CardHeader>
        <ApplicantEditor
          cohorts={cohorts}
          existing={{
            id,
            ref: application.ref,
            cohortName,
            fullName: application.fullName,
            email: application.email,
            phone: application.phone,
            whatsapp: application.whatsapp ?? "",
            country: application.country,
            city: application.city,
            dob: application.dob.toISOString().slice(0, 10),
            qualification: application.qualification,
            reason: application.reason,
            note: application.reviewNotes?.replace(/^Recorded by the office:?\s*/, "") ?? "",
            olevel: attachment(application.olevel),
            photo: attachment(application.photo),
          }}
        />
      </Card>
    </div>
  );
}
