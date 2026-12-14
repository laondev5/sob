import { notFound } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarDays,
  FileText,
  IdCard,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Quote,
  ShieldExclamationPoint,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Art } from "@/components/illustration";
import { DecisionPanel } from "@/components/admin/decision-panel";
import { PersonDelete } from "@/components/admin/people-delete";
import { DocumentPreview } from "@/components/apply/document-preview";
import { findApplication } from "@/lib/services/applications";
import { requireStaff, roleOf } from "@/lib/session";
import { signedDownloadUrl } from "@/lib/storage";
import { humanSize } from "@/lib/storage/files";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function ApplicationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireStaff();
  const { id } = await params;
  const application = await findApplication(id);
  if (!application) notFound();

  const role = roleOf(session);
  const canEdit = role === "admin" || role === "super_admin";
  const canDelete = role === "super_admin";

  /* Two links per document, minted from the stored application record — never from a
     request parameter. The long one downloads; the two-minute inline one feeds the
     preview dialog. A signing failure degrades to "no preview" rather than a crash. */
  const [olevelUrl, photoUrl] = await Promise.all([
    application.olevel.key
      ? signedDownloadUrl(application.olevel.key, application.olevel.filename, 600).catch(() => null)
      : null,
    application.photo.key
      ? signedDownloadUrl(application.photo.key, application.photo.filename, 600).catch(() => null)
      : null,
  ]);
  const [olevelPreview, photoPreview] = await Promise.all([
    application.olevel.key
      ? signedDownloadUrl(application.olevel.key, application.olevel.filename, 120, "inline").catch(() => null)
      : null,
    application.photo.key
      ? signedDownloadUrl(application.photo.key, application.photo.filename, 120, "inline").catch(() => null)
      : null,
  ]);
  const age = Math.floor((Date.now() - application.dob.getTime()) / (365.25 * 24 * 3600 * 1000));

  const facts = [
    { icon: Mail, label: "Email", value: application.email, href: `mailto:${application.email}` },
    { icon: Phone, label: "Phone", value: application.phone },
    { icon: Phone, label: "WhatsApp", value: application.whatsapp || "Not given" },
    { icon: MapPin, label: "From", value: [application.city, application.country].filter(Boolean).join(", ") },
    { icon: CalendarDays, label: "Date of birth", value: `${formatWat(application.dob, { day: "numeric", month: "long", year: "numeric" })} · ${age}` },
    { icon: IdCard, label: "Qualification", value: application.qualification },
  ];

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-5">
        <div className="relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/admin/applications"
              className="press inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:text-heading"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              Back to the queue
            </Link>
            {canEdit ? (
              <Link
                href={`/admin/applications/${application._id!.toHexString()}/edit`}
                className="press inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-[12.5px] font-semibold text-heading"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                Edit application
              </Link>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap items-start gap-3">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft font-display text-[15px] font-bold text-accent-strong">
              {initialsFor(application.fullName)}
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="text-[1.5rem] leading-tight">{application.fullName}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
                <Badge tone="neutral">Applied {formatWat(application.submittedAt, { day: "numeric", month: "short" })}</Badge>
                <span className="min-w-0 truncate font-semibold tracking-[0.04em] text-heading">
                  {application.ref}
                </span>
              </p>
            </div>
            <span aria-hidden="true" className="pointer-events-none hidden h-[110px] w-[110px] text-chroma-leaf-soft lg:block">
              <Art art="sprout" />
            </span>
          </div>
        </div>

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Why they want to study biodiversity</CardTitle>
          </CardHeader>
          <blockquote className="relative rounded-2xl bg-surface-2 p-4 pl-11 text-[13.5px] leading-relaxed text-fg">
            <Quote
              className="absolute left-3.5 top-3.5 h-4 w-4 text-accent"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <p className="whitespace-pre-line break-words">{application.reason}</p>
          </blockquote>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {facts.map((fact) => {
              const Icon = fact.icon;
              return (
                <div key={fact.label} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted-foreground">
                    <Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                      {fact.label}
                    </dt>
                    <dd className="break-words text-[13px] font-semibold text-heading">
                      {fact.href ? (
                        <a href={fact.href} className="hover:underline">
                          {fact.value}
                        </a>
                      ) : (
                        fact.value
                      )}
                    </dd>
                  </div>
                </div>
              );
            })}
          </dl>
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-4">
            <CardTitle>Documents</CardTitle>
            <Badge tone="neutral">Private · links expire in 10 minutes</Badge>
          </CardHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Document
              title="Secondary school certificate"
              storageKey={application.olevel.key}
              mime={application.olevel.mime}
              filename={application.olevel.filename}
              bytes={application.olevel.bytes}
              url={olevelUrl}
              previewSrc={olevelPreview}
            />
            <Document
              title="Passport photograph"
              storageKey={application.photo.key}
              mime={application.photo.mime}
              filename={application.photo.filename}
              bytes={application.photo.bytes}
              url={photoUrl}
              previewSrc={photoPreview}
            />
          </div>
          <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-muted-foreground">
            <ShieldExclamationPoint className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            These belong to an applicant who has not yet enrolled. Download them only into the
            programme&rsquo;s own records, and never forward them.
          </p>
        </Card>
      </div>

      <aside className="min-w-0 space-y-5">
        <DecisionPanel
          applicationId={application._id!.toHexString()}
          refNumber={application.ref}
          fullName={application.fullName}
          status={application.status}
          note={application.decisionNote ?? ""}
          regId={application.regId ?? null}
        />

        {canDelete ? (
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Remove this application</CardTitle>
            </CardHeader>
            <p className="mb-3 text-[12px] leading-relaxed text-muted-foreground">
              For a record entered by mistake. It is refused once the applicant has become a student — the
              application is then the record they were admitted on.
            </p>
            <PersonDelete
              kind="application"
              entityId={application._id!.toHexString()}
              confirmWord={application.ref}
              title={application.fullName}
              redirectTo="/admin/applications"
              consequence="This deletes the application and its uploaded documents. It cannot be undone."
            />
          </Card>
        ) : null}
      </aside>
    </div>
  );
}

function Document({
  title,
  storageKey,
  mime,
  filename,
  bytes,
  url,
  previewSrc,
}: {
  title: string;
  storageKey: string;
  mime: string;
  filename: string;
  bytes: number;
  /** 10-minute link the browser downloads with. */
  url: string | null;
  /** 2-minute inline link the preview dialog loads. */
  previewSrc: string | null;
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface-2 p-3.5">
      <div className="flex items-start gap-2.5">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface text-chroma-water">
          <FileText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-heading">{title}</p>
          <p className="truncate text-[11.5px] text-muted-foreground">{filename || "Not attached"}</p>
          {bytes > 0 ? <p className="text-[11.5px] text-muted-foreground">{humanSize(bytes)}</p> : null}
        </div>
      </div>
      {previewSrc ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <DocumentPreview
            attachment={{ key: storageKey, filename, mime: mime || "application/octet-stream" }}
            src={previewSrc}
            label="Preview"
          />
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noreferrer noopener"
              className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12px] font-semibold text-heading hover:border-accent"
            >
              Download
            </a>
          ) : null}
        </div>
      ) : url ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer noopener"
          className="press mt-3 inline-flex h-9 w-full items-center justify-center rounded-xl bg-accent text-[12.5px] font-semibold text-accent-contrast"
        >
          Open securely
        </a>
      ) : (
        <span className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-xl bg-surface text-[12px] font-semibold text-muted-foreground">
          Not attached
        </span>
      )}
    </div>
  );
}

function initialsFor(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
