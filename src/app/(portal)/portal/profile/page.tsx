import Link from "next/link";
import {
  AtSign,
  BadgeCheck,
  CalendarDays,
  FileText,
  IdCard,
  LockKeyhole,
  Mail,
  MapPin,
  Phone,
  ScrollText,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Art } from "@/components/illustration";
import { ChangePasswordForm } from "@/components/account/change-password-form";
import { ProfileDocuments, ProfileIdentity } from "@/components/portal/profile-documents";
import { SignOutButton } from "@/components/portal/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Note } from "@/components/ui/empty";
import { toneStyle } from "@/components/ui/tint";
import { loadProfile } from "@/lib/services/profile";
import { requireStudent } from "@/lib/session";
import { formatWat, initials } from "@/lib/utils";
import { DEFAULT_CONTACT_EMAIL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = { title: "My profile" };

const STUDENT_STATUS: Record<string, { label: string; tone: "success" | "neutral" | "danger" | "gold" }> = {
  active: { label: "Active", tone: "success" },
  graduated: { label: "Graduated", tone: "gold" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  suspended: { label: "Suspended", tone: "danger" },
};

function Row({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
  href?: string;
}) {
  const body = (
    <>
      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted-foreground">
        <Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
          {label}
        </span>
        <span className="block truncate text-[13px] font-semibold text-heading">{value}</span>
      </span>
    </>
  );
  return href ? (
    <Link href={href} className="press flex items-center gap-3 py-2 no-underline">
      {body}
    </Link>
  ) : (
    <div className="flex items-center gap-3 py-2">{body}</div>
  );
}

export default async function ProfilePage() {
  const session = await requireStudent();
  const profile = await loadProfile(session.user.id);
  const status = STUDENT_STATUS[profile.student?.status ?? "active"] ?? STUDENT_STATUS.active!;
  const app = profile.application;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20.5rem]">
      <div className="min-w-0 space-y-5">
        <section
          className="lift tint-card relative overflow-hidden rounded-[24px] p-5 sm:p-6"
          style={toneStyle("leaf")}
        >
          <div className="relative z-10 flex flex-wrap items-center gap-4">
            {profile.identity?.passport.url ? (
              <span className="inline-flex h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-white ring-2 ring-white/60">
                {/* eslint-disable-next-line @next/next/no-img-element -- five-minute signed link; an optimizer cache would outlive it */}
                <img
                  src={profile.identity.passport.url}
                  alt={`Passport photograph on file for ${profile.student?.fullName ?? profile.user?.name ?? "this student"}`}
                  className="h-full w-full object-cover"
                />
              </span>
            ) : (
              <span className="tint-chip inline-flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl font-display text-[20px] font-semibold">
                {initials(profile.student?.fullName ?? profile.user?.name ?? session.user.name ?? "S")}
              </span>
            )}
            <div className="min-w-0">
              <h1 className="truncate font-display text-[1.45rem] leading-tight">
                {profile.student?.fullName ?? profile.user?.name ?? session.user.name}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px]">
                <span className="tint-solid inline-flex h-7 items-center rounded-lg px-2.5 font-semibold">
                  {profile.student?.regId ?? "No registration number yet"}
                </span>
                <span className="opacity-90">
                  {profile.cohortName ?? "No cohort assigned"} · {status.label}
                </span>
              </p>
            </div>
          </div>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-6 -bottom-4 hidden h-[150px] w-[150px] opacity-90 sm:block"
          >
            <Art art="sprout" />
          </span>
        </section>

        {profile.identity ? (
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>The photograph and certificate on your file</CardTitle>
              <Badge tone="success">From your application</Badge>
            </CardHeader>
            <ProfileIdentity passport={profile.identity.passport} olevel={profile.identity.olevel} />
            <p className="mt-4 text-[11.5px] leading-relaxed text-muted-foreground">
              These are the files the panel admitted you on. If either one is the wrong document, or
              the photograph is not you, the office replaces it against the original — say so using the
              address on this page.
            </p>
          </Card>
        ) : null}

        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>What the programme holds</CardTitle>
            <span className="text-[11.5px] text-muted-foreground">Visible only to you and the office</span>
          </CardHeader>
          <div className="divide-y divide-border-soft">
            <Row icon={AtSign} label="Sign-in email" value={profile.user?.email ?? session.user.email ?? "—"} />
            <Row icon={IdCard} label="Registration number" value={profile.student?.regId ?? "Awaiting admission"} />
            <Row icon={CalendarDays} label="Account created" value={profile.user ? formatWat(profile.user.createdAt, { day: "numeric", month: "long", year: "numeric" }) : "—"} />
            {app && (
              <>
                <Row icon={Phone} label="Phone" value={app.phone} />
                {app.whatsapp && <Row icon={Phone} label="WhatsApp" value={app.whatsapp} />}
                <Row icon={MapPin} label="Location" value={[app.city, app.country].filter(Boolean).join(", ") || "—"} />
                <Row
                  icon={CalendarDays}
                  label="Date of birth"
                  value={formatWat(app.dob, { day: "numeric", month: "long", year: "numeric" })}
                />
                <Row icon={FileText} label="Qualification declared" value={app.qualification} />
              </>
            )}
          </div>
          <Note tone="info" icon={<ShieldCheck className="h-4 w-4" strokeWidth={2} />}>
            <p className="font-semibold">These came from your application and cannot be edited here.</p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              A name, date of birth or certificate change alters a legal record, so it is made by the
              office against a document and written to the audit trail.
              {" "}
              <a
                href={`mailto:${DEFAULT_CONTACT_EMAIL}?subject=${encodeURIComponent(`Record correction — ${profile.student?.regId ?? app?.ref ?? ""}`)}`}
                className="font-semibold underline underline-offset-4"
              >
                Email the programme office
              </a>
              {" "}with what is wrong.
            </p>
          </Note>
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Your documents</CardTitle>
            <Badge tone="neutral">{profile.files.length} on file</Badge>
          </CardHeader>
          {!profile.storageReady && (
            <p className="mb-3 rounded-2xl border border-warning/35 bg-warning-soft px-4 py-3 text-[12.5px] text-heading">
              Document storage is not configured on this deployment, so files are listed but cannot be
              opened. The bucket credentials are set by the programme office.
            </p>
          )}
          <ProfileDocuments files={profile.files} />
          <p className="mt-4 text-[11.5px] leading-relaxed text-muted-foreground">
            Every link here is signed for about five minutes and bound to your account. Copying it to
            someone else stops working shortly and does not grant them access to the rest of your record.
          </p>
        </Card>
      </div>

      <aside className="min-w-0 space-y-5">
        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Admission</CardTitle>
            {app && <Badge tone="success">{app.decisionLabel}</Badge>}
          </CardHeader>
          {app ? (
            <dl className="space-y-2.5 text-[12.5px]">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">Reference</dt>
                <dd className="font-semibold text-heading">{app.ref}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">Applied</dt>
                <dd className="font-semibold text-heading">
                  {formatWat(app.submittedAt, { day: "numeric", month: "short", year: "numeric" })}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">Decision</dt>
                <dd className="font-semibold text-heading">
                  {app.decidedAt
                    ? formatWat(app.decidedAt, { day: "numeric", month: "short", year: "numeric" })
                    : "Pending"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted-foreground">Admitted to</dt>
                <dd className="font-semibold text-heading">
                  {profile.student
                    ? formatWat(profile.student.admittedAt, { day: "numeric", month: "short", year: "numeric" })
                    : "—"}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              No application file is linked to this account yet. If you were admitted before the portal
              existed, the office can attach your record.
            </p>
          )}
          {app && profile.applicationGuessed && (
            <p className="mt-3 text-[11.5px] text-muted-foreground">
              Matched by the email on this account rather than a direct link, so tell the office if the
              reference above is not yours.
            </p>
          )}
          <Link
            href="/track"
            className="press mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border text-[12.5px] font-semibold text-heading transition-colors hover:border-accent"
          >
            <ScrollText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            Track an application
          </Link>
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Certificate</CardTitle>
          </CardHeader>
          {profile.certificate ? (
            <>
              <p className="inline-flex items-center gap-2 text-[13px] font-semibold text-heading">
                <BadgeCheck className="h-4 w-4 text-success" strokeWidth={2} aria-hidden="true" />
                {profile.certificate.serial}
              </p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                Issued {formatWat(profile.certificate.issuedAt, { day: "numeric", month: "short", year: "numeric" })}
                {profile.certificate.award ? ` · ${profile.certificate.award}` : ""}
              </p>
              <Link
                href={profile.certificate.verifyHref}
                className="press mt-3 inline-flex h-10 w-full items-center justify-center rounded-xl bg-accent text-[12.5px] font-semibold text-accent-contrast no-underline"
              >
                Open the public verification page
              </Link>
            </>
          ) : (
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              Not issued yet. Certificates follow a released result and each one carries a serial anyone
              can check at{" "}
              <Link href="/verify" className="font-semibold text-accent-strong hover:underline">
                /verify
              </Link>
              .
            </p>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader className="mb-3">
            <CardTitle>Security</CardTitle>
          </CardHeader>
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">
            Your password is hashed and never stored in plain text; sessions expire after 14 days of
            inactivity. Changing it signs out every other device unless you uncheck that.
          </p>
          <div className="mt-4">
            <ChangePasswordForm compact />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-border pt-4">
            <SignOutButton
              className="press inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-[12.5px] font-semibold text-heading transition-colors hover:border-danger hover:text-danger"
            />
            <span className="text-[12.5px] font-semibold text-muted-foreground">Sign out of this device</span>
          </div>
          <Link
            href="/portal/results"
            className="press mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border text-[12.5px] font-semibold text-heading transition-colors hover:border-accent"
          >
            <LockKeyhole className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            View my results
          </Link>
        </Card>

        <Card className="p-5 text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-strong">
            <UserRound className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
          </span>
          <p className="mt-3 text-[13px] font-semibold text-heading">Something wrong on this page?</p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            The office is the only route that changes a record, and every change is logged.
          </p>
          <a
            href={`mailto:${DEFAULT_CONTACT_EMAIL}`}
            className="press mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-accent text-[12.5px] font-semibold text-accent-contrast no-underline"
          >
            <Mail className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            {DEFAULT_CONTACT_EMAIL}
          </a>
        </Card>
      </aside>
    </div>
  );
}
