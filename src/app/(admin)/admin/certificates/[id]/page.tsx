import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, BadgeCheck, PenLine } from "lucide-react";
import { CertificateDocument } from "@/components/certificates/certificate-document";
import { CertificateEditForm } from "@/components/admin/certificate-edit-form";
import { Badge } from "@/components/ui/badge";
import { collections } from "@/lib/db/collections";
import { requireStaff } from "@/lib/session";
import { certificateDesignView } from "@/lib/services/certificate-design";
import { certificateById } from "@/lib/services/certificates";
import { programmeSetting } from "@/lib/services/programme";
import { formatWat, watDayKey } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Certificate" };

/**
 * One issued certificate: the face as it will print, and the form that corrects
 * it. Serial and verification token are read-only — they are what a printed copy
 * and an employer's bookmark already resolve to.
 */
export default async function AdminCertificatePage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const doc = await certificateById(id);
  if (!doc) notFound();

  const [design, settings, { cohorts }] = await Promise.all([
    certificateDesignView(),
    programmeSetting(),
    collections(),
  ]);
  const cohort = await cohorts.findOne({ _id: doc.cohortId });
  const issued = formatWat(doc.issuedAt, { day: "numeric", month: "long", year: "numeric" });
  const revoked = doc.status === "revoked";

  return (
    <div className="mx-auto max-w-[62rem] space-y-5">
      <div>
        <Link
          href="/admin/certificates"
          className="press inline-flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground no-underline transition-colors hover:text-heading"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Certificates
        </Link>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="display-3 flex items-center gap-2 break-words">
              <PenLine className="h-5 w-5 shrink-0 text-accent" strokeWidth={1.9} aria-hidden="true" />
              {doc.serial}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
              <Badge tone={revoked ? "danger" : "success"}>{revoked ? "Withdrawn" : "Valid"}</Badge>
              <span className="min-w-0 truncate">{doc.holderName}</span>
              <span aria-hidden="true">·</span>
              <span>Issued {issued}</span>
            </p>
          </div>
          <Link
            href={`/verify/${doc.verifyToken}`}
            className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 text-[13px] font-semibold text-heading no-underline transition-colors hover:border-accent"
          >
            <BadgeCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            Verification page
          </Link>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:items-start">
        <div className="space-y-4">
          <CertificateEditForm
            certificate={{
              id: String(doc._id),
              serial: doc.serial,
              holderName: doc.holderName,
              programme: doc.programme,
              award: doc.award ?? "",
              issuedAt: watDayKey(doc.issuedAt),
              status: doc.status,
            }}
          />
          <div className="rounded-2xl border border-border bg-surface-2 px-4 py-3.5 text-[12px] leading-relaxed text-muted-foreground">
            Every correction is written to the audit log with the before and after. The serial and the
            random verification token are not editable, so an employer holding an old printed copy keeps
            resolving to the same record.
          </div>
        </div>

        <div className="min-w-0">
          <p className="eyebrow eyebrow-line">The document as it prints</p>
          <div className="mt-3">
            <CertificateDocument
              design={design}
              holderName={doc.holderName}
              programme={doc.programme}
              cohortName={cohort?.name ?? ""}
              serial={doc.serial}
              award={doc.award ?? null}
              issuedAtLabel={issued}
              awardedBy={settings.name}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
