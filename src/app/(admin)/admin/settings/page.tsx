import Link from "next/link";
import {
  CalendarClock,
  CircleCheck,
  CircleExclamationPoint,
  Globe,
  Mail,
  ScrollText,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, Note } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneStyle, type Tone } from "@/components/ui/tint";
import { SettingsForm, type SettingFieldInput } from "@/components/admin/settings-form";
import { ClearOverrideButton } from "@/components/admin/results-gate-controls";
import { GoogleConnectCard } from "@/components/admin/google-connect";
import { googleReady } from "@/lib/google/config";
import { requireStaff } from "@/lib/session";
import { currentCohort } from "@/lib/services/programme";
import { googleConnection } from "@/lib/services/google";
import { PROGRAMME_FIELDS, readProgrammeSetting, registrationWindow, resultsGates } from "@/lib/services/settings";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

const COHORT_STATUS_LABEL: Record<string, string> = {
  draft: "Not opened",
  open: "Accepting",
  active: "Running",
  completed: "Closed",
};

const FIELD_ICON = {
  text: Settings,
  timezone: Globe,
  email: Mail,
  number: CalendarClock,
} as const;

const FIELD_TONE: Record<SettingFieldInput["kind"], Tone> = {
  text: "leaf",
  timezone: "water",
  email: "gold",
  number: "moss",
};

/**
 * The one screen where a switch explains itself. Every value here is read by a
 * cron job or an email template later, so the page states the downstream effect
 * next to the input rather than leaving the office to discover it at 03:00.
 */
export default async function AdminSettingsPage() {
  const staff = await requireStaff();

  const [setting, gates, cohort, connection] = await Promise.all([
    readProgrammeSetting(),
    resultsGates(),
    currentCohort(),
    googleConnection(staff.user.id),
  ]);
  const reg = registrationWindow(cohort);

  /* Flatten everything to plain strings before it crosses into client code —
     no Date, no ObjectId, and nothing from a `server-only` module downstream. */
  const fields: SettingFieldInput[] = PROGRAMME_FIELDS.map((field) => ({
    key: field.key,
    label: field.label,
    hint: field.hint,
    kind: field.kind,
    effects: field.consumers.map((consumer) => consumer.effect),
  }));

  const initial = {
    name: setting.name,
    timezone: setting.timezone,
    contactEmail: setting.contactEmail,
    checkInOpenMinutes: setting.checkInOpenMinutes,
    checkInCloseMinutes: setting.checkInCloseMinutes,
  };

  const overridden = gates.filter((row) => row.overrideAt !== null).length;
  const openGates = gates.filter(
    (row) => (row.overrideAt ?? row.fallbackAt) !== null && (row.overrideAt ?? row.fallbackAt)! <= new Date(),
  ).length;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Programme switches"
          value={PROGRAMME_FIELDS.length}
          foot="Each one names the code that reads it, so nobody edits a number blind."
          tone="leaf"
          icon={Settings}
        />
        <Stat
          label="Results overrides set"
          value={overridden}
          foot={
            overridden === 0
              ? "Every cohort releases on its own assessment date"
              : `${gates.length - overridden} of ${gates.length} cohorts still follow the assessment date`
          }
          tone={overridden > 0 ? "gold" : "water"}
          icon={CalendarClock}
        />
        <Stat
          label="Release gates open"
          value={openGates}
          foot={openGates === 0 ? "No student can see marks yet" : "Students in these cohorts can see their results now"}
          tone={openGates > 0 ? "moss" : "clay"}
          icon={ShieldCheck}
        />
        <Stat
          label="Registration window"
          value={reg ? COHORT_STATUS_LABEL[reg.status] : "None"}
          foot={
            reg
              ? `Applications ${reg.status === "open" || reg.status === "active" ? "follow these dates on the cohort row" : "are closed until these dates arrive"}. The window lives on the cohort, not here.`
              : "Create a cohort to open applications"
          }
          tone="berry"
          icon={Globe}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <CardHeader className="mb-4 flex-wrap gap-3">
            <CardTitle>Programme settings</CardTitle>
            <span className="tint-chip inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold" style={toneStyle("leaf")}>
              One document, audited on save
            </span>
          </CardHeader>
          <SettingsForm initial={initial} fields={fields} />
        </Card>

        <div className="space-y-4">
          <Note tone="info" icon={<ScrollText className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}>
            <strong className="font-semibold text-heading">Three of these reach students directly.</strong>{" "}
            The two check-in minutes decide when the present button appears on a class and when the cron tick records
            an absence. The contact address is printed inside the application-received email. The programme name feeds
            public page metadata and the assistant&rsquo;s grounding brief. Every save is audited with the value it
            replaced.
          </Note>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>What each switch changes</CardTitle>
            </CardHeader>
            <ul className="space-y-2.5">
              {PROGRAMME_FIELDS.map((field) => {
                const Icon = FIELD_ICON[field.kind];
                return (
                  <li key={String(field.key)} className="flex items-start gap-2.5">
                    <span
                      className="tint-chip inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold"
                      style={toneStyle(FIELD_TONE[field.kind])}
                      aria-hidden="true"
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-semibold text-heading">{field.label}</span>
                      <span className="block text-[11.5px] leading-snug text-muted-foreground">
                        {field.consumers.map((consumer) => consumer.effect).join(" ")}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted-foreground">
                        {field.consumers.map((consumer) => consumer.code).join(" · ")}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>

      <Card className="p-5">
        <CardHeader className="mb-3 flex-wrap gap-3">
          <CardTitle>Results release gates</CardTitle>
          <Link
            href="/admin/results"
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading no-underline transition-colors hover:border-accent"
          >
            Set a date on the results screen
          </Link>
        </CardHeader>

        {gates.length === 0 ? (
          <Empty
            icon={<CalendarClock />}
            title="No cohorts to gate"
            hint="A release gate exists per cohort. Create the cohort first, then its assessments carry their own publish-results date — this table just shows what the portal will honour."
            action={
              <Link
                href="/admin/cohorts/new"
                className="press inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline transition-colors hover:border-accent"
              >
                Create a cohort
              </Link>
            }
          />
        ) : (
          <>
            <p className="mb-3 text-[12px] leading-relaxed text-muted-foreground">
              A student sees a mark only after its cohort&rsquo;s date arrives <em>and</em> the row is published. An
              override written here replaces the assessment date for the whole cohort, so it moves everybody at once
              — including anyone whose paper is still ungraded, who would then see a zero.
            </p>
            <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_7.5rem_minmax(0,1.3fr)_9.5rem] gap-3 border-b border-border-soft pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground lg:grid">
              <span>Cohort</span>
              <span>Release date used</span>
              <span>Opened</span>
              <span>Otherwise falls back to</span>
              <span>Manual override</span>
            </div>
            <ul className="space-y-2.5 lg:space-y-0 lg:divide-y lg:divide-border-soft">
              {gates.map((row) => {
                const effective = row.overrideAt ?? row.fallbackAt;
                const opened = effective !== null && effective <= new Date();
                const tone: Tone = effective === null ? "clay" : opened ? "moss" : "gold";
                return (
                  <li
                    key={row.cohortId}
                    style={toneStyle(tone)}
                    className="tint-card grid gap-2.5 p-3.5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_7.5rem_minmax(0,1.3fr)_9.5rem] lg:items-center lg:gap-3 lg:bg-transparent lg:p-2.5"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-semibold text-heading">{row.cohortName}</span>
                      <span className="tint-muted block truncate text-[11.5px]">{row.year} intake</span>
                    </span>
                    <span className="min-w-0 truncate text-[12.5px] font-semibold tabular-nums">
                      {effective ? formatLagos(effective) : "No date anywhere"}
                    </span>
                    <span className="lg:w-fit">
                      {effective === null ? (
                        <span className="tint-chip inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                          Unset
                        </span>
                      ) : opened ? (
                        <span className="tint-solid inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                          <CircleCheck className="h-3 w-3" strokeWidth={2.2} aria-hidden="true" />
                          Open
                        </span>
                      ) : (
                        <span className="tint-chip inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                          Held
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 truncate text-[11.5px] text-muted-foreground">
                      {row.overrideAt ? row.fallbackSource : "No override — this date is live"}
                    </span>
                    <span className="lg:text-right">
                      {row.overrideAt ? (
                        <ClearOverrideButton cohortId={row.cohortId} cohortName={row.cohortName} />
                      ) : (
                        <span className="text-[11.5px] text-muted-foreground">—</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <section className="space-y-3">
        <h2 className="text-[1.05rem] font-medium text-heading">Online classes &amp; Google Meet</h2>
        <GoogleConnectCard
          connection={{
            ready: googleReady(),
            connected: connection.connected,
            email: connection.email,
            usable: connection.usable,
            needsAttention: connection.needsAttention,
            eventsCreated: connection.eventsCreated,
            returnTo: "/admin/settings",
          }}
        />
      </section>

      <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3.5 text-[12px] leading-relaxed text-muted-foreground">
        <CircleExclamationPoint className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        <p className="min-w-0">
          {reg ? (
            <>
              Registration for <strong className="font-semibold text-heading">{cohort?.name ?? "the current cohort"}</strong>{" "}
              runs <span className="whitespace-nowrap">{formatLagos(reg.opensAt)}</span> to{" "}
              <span className="whitespace-nowrap">{formatLagos(reg.closesAt)}</span> and the cohort is currently{" "}
              <strong className="font-semibold text-heading">{reg.status}</strong>. That window lives on the cohort
              document, not in settings: <code className="rounded bg-surface px-1 py-0.5 text-[11.5px]">{reg.code}</code>{" "}
              reads the row directly, so a second copy editable here would disagree with the apply form the moment
              someone changed one of them.{" "}
              <Link href="/admin/cohorts" className="font-semibold text-accent-strong underline">
                Edit it on the cohorts page
              </Link>
              .
            </>
          ) : (
            <>
              There is no cohort yet, so the public apply form is closed for everyone. Results dates, check-in windows
              and Meet rooms all hang off a cohort, so{" "}
              <Link href="/admin/cohorts/new" className="font-semibold text-accent-strong underline">
                create one
              </Link>{" "}
              before relying on anything on this page.
            </>
          )}
        </p>
      </div>
    </div>
  );
}

/** Lagos is UTC+1 all year; print the same wall clock the portal uses everywhere. */
function formatLagos(date: Date) {
  return formatWat(date, { day: "numeric", month: "short", year: "numeric" });
}
