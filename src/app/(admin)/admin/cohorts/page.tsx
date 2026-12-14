import Link from "next/link";
import {
  Archive,
  ArrowRight,
  CalendarClock,
  Inbox,
  Layers,
  Pencil,
  Plus,
  Users,
} from "lucide-react";
import { Art } from "@/components/illustration";
import { CohortArchive } from "@/components/admin/cohort-archive";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { listCohortViews, type CohortView } from "@/lib/services/admin-cohorts";
import { requireStaff, roleOf } from "@/lib/session";
import { formatWat, plural, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cohorts" };

const STATUS_TONE = {
  draft: "neutral",
  open: "success",
  active: "info",
  completed: "gold",
} as const;

const WINDOW_COPY: Record<CohortView["window"], { label: string; tone: "neutral" | "info" | "success" | "warn" }> = {
  archived: { label: "archived", tone: "neutral" },
  never_opens: { label: "not published", tone: "neutral" },
  not_started: { label: "opens soon", tone: "info" },
  open: { label: "accepting applications", tone: "success" },
  closed: { label: "window closed", tone: "warn" },
};

const day = (iso: string) => formatWat(new Date(iso), { day: "numeric", month: "short", year: "numeric" });
const dayShort = (iso: string) => formatWat(new Date(iso), { day: "numeric", month: "short" });

export default async function CohortsPage() {
  const session = await requireStaff();
  const role = roleOf(session);
  const canWrite = role === "admin" || role === "super_admin";

  const all = await listCohortViews();
  const cohorts = all.filter((row) => !row.archivedAt);
  const archived = all.filter((row) => row.archivedAt);
  const now = new Date();

  const openNow = cohorts.filter((row) => row.window === "open");
  const students = cohorts.reduce((sum, row) => sum + row.counts.students, 0);
  const applications = cohorts.reduce((sum, row) => sum + row.counts.applications, 0);
  const nextDeadline = cohorts
    .filter((row) => row.status !== "draft" && new Date(row.regCloseAt) > now)
    .sort((a, b) => new Date(a.regCloseAt).getTime() - new Date(b.regCloseAt).getTime())[0];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Cohorts"
          value={cohorts.length}
          foot={
            cohorts.length === 0
              ? all.length > 0
                ? "Every cohort is archived"
                : "None exist — /apply cannot open"
              : archived.length > 0
                ? `${plural(archived.length, "archived cohort")} kept out of every picker`
                : "Across every academic year"
          }
          tone="leaf"
          icon={Layers}
        />
        <Stat
          label="Accepting applications"
          value={openNow.length}
          foot={
            openNow.length === 0
              ? "No published cohort is inside its window right now"
              : openNow.map((row) => row.name).join(", ")
          }
          tone={openNow.length > 0 ? "gold" : "moss"}
          icon={Inbox}
          emphasis
        />
        <Stat
          label="Enrolled students"
          value={students}
          foot={`${applications} application${applications === 1 ? "" : "s"} on file across all cohorts`}
          tone="water"
          icon={Users}
        />
        <Stat
          label="Next deadline"
          value={nextDeadline ? dayShort(nextDeadline.regCloseAt) : "—"}
          foot={
            nextDeadline
              ? `${nextDeadline.name} stops accepting applications that day`
              : "Every published window has closed"
          }
          tone={nextDeadline ? "berry" : "moss"}
          icon={CalendarClock}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Programme cohorts</CardTitle>
          {canWrite ? (
            <Link
              href="/admin/cohorts/new"
              className="press md:ml-auto inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
            >
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              New cohort
            </Link>
          ) : (
            <p className="md:ml-auto text-[12px] text-muted-foreground">
              Reviewers can read cohorts; only an admin can change one.
            </p>
          )}
        </CardHeader>

        {all.length === 0 ? (
          <Empty
            icon={<Layers />}
            title="No cohort has been created yet"
            hint="A cohort is what applications are made against: it carries the academic year, the class dates and the window the public application form is open in. Until one exists, /apply refuses and redirects to the programme page, and nothing can be admitted."
            action={
              canWrite ? (
                <Link
                  href="/admin/cohorts/new"
                  className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast no-underline"
                >
                  <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  Create the first cohort
                </Link>
              ) : undefined
            }
          />
        ) : cohorts.length === 0 ? (
          <p className="rounded-2xl bg-surface-2 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
            Every cohort is archived, so <code className="font-mono">/apply</code> has nothing to point
            at. Restore one from the archived list below to use it again.
          </p>
        ) : (
          <>
            <div className="hidden border-b border-border-soft pb-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground lg:grid lg:grid-cols-[minmax(0,1fr)_10.5rem] lg:gap-3">
              <div className="grid grid-cols-[minmax(0,1.9fr)_9.5rem_minmax(0,1.4fr)_minmax(0,1.5fr)_minmax(0,7.5rem)] gap-3">
                <span>Cohort</span>
                <span>Status</span>
                <span>Classes</span>
                <span>Application window</span>
                <span>People</span>
              </div>
              <span className="text-right">
                <span className="sr-only">Actions</span>
              </span>
            </div>
            <ul className="space-y-2.5 lg:space-y-0 lg:divide-y lg:divide-border-soft">
              {cohorts.map((row) => (
                <CohortRow key={row.id} row={row} canWrite={canWrite} />
              ))}
            </ul>
          </>
        )}
      </Card>

      {archived.length > 0 ? (
        <Card className="p-5">
          <CardHeader className="mb-4 flex-wrap gap-3">
            <CardTitle className="flex items-center gap-2">
              <Archive className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              Archived cohorts
            </CardTitle>
            <p className="md:ml-auto text-[12px] text-muted-foreground">
              {plural(archived.length, "cohort")} — out of <code className="font-mono">/apply</code> and every
              picker; every record stays. Restore one to use it again.
            </p>
          </CardHeader>
          <ul className="space-y-2.5 lg:space-y-0 lg:divide-y lg:divide-border-soft">
            {archived.map((row) => (
              <CohortRow key={row.id} row={row} canWrite={canWrite} />
            ))}
          </ul>
        </Card>
      ) : null}

      <p className="flex items-start gap-2.5 rounded-2xl bg-surface-2 px-4 py-3 text-[12px] leading-relaxed text-muted-foreground">
        <Art art="policy" className="h-8 w-8 shrink-0" />
        <span className="min-w-0">
          Dates written here are what applicants are told: the window is printed on the application form
          and quoted in the acknowledgement email. A cohort that has students keeps its registration-number
          template for good, so the next intake is a new cohort rather than an edit of this one. Archive an
          intake that has run — it keeps every record and can be restored — rather than deleting it; only a
          cohort nothing points at can be removed for good.
        </span>
      </p>
    </div>
  );
}

function CohortRow({ row, canWrite }: { row: CohortView; canWrite: boolean }) {
  const win = WINDOW_COPY[row.window];

  return (
    <li className="rounded-2xl border border-border-soft p-3 lg:rounded-none lg:border-0 lg:p-0 lg:last:border-0">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_10.5rem] lg:items-center lg:gap-3 lg:p-2.5 lg:hover:bg-surface-2">
        <Link
          href={`/admin/cohorts/${row.id}`}
          className="press block no-underline lg:grid lg:grid-cols-[minmax(0,1.9fr)_9.5rem_minmax(0,1.4fr)_minmax(0,1.5fr)_minmax(0,7.5rem)] lg:items-center lg:gap-3"
        >
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="min-w-0 truncate text-[13.5px] font-semibold">{row.name}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="block truncate text-[11.5px] text-muted-foreground">
              Year {row.year} ·{" "}
              {row.archivedAt
                ? `archived ${relativeTime(new Date(row.archivedAt))}`
                : `created ${relativeTime(new Date(row.createdAt))}`}
            </span>
          </span>
          <span className="mt-2 flex flex-wrap items-center gap-1.5 lg:mt-0">
            <Badge tone={STATUS_TONE[row.status]}>{row.status}</Badge>
            <Badge tone={win.tone}>{win.label}</Badge>
          </span>
          <span className="mt-2 block text-[12px] lg:mt-0">
            {day(row.startsAt)} → {day(row.endsAt)}
          </span>
          <span className="mt-1 block text-[12px] text-muted-foreground lg:mt-0">
            {row.status === "draft" || row.archivedAt ? (
              row.archivedAt ? "not in force while archived" : "not published yet"
            ) : (
              <>
                {dayShort(row.regOpenAt)} → {dayShort(row.regCloseAt)},{" "}
                {formatWat(new Date(row.regCloseAt), { hour: "2-digit", minute: "2-digit" })} UTC+1
              </>
            )}
          </span>
          <span className="mt-2 block min-w-0 truncate text-[11.5px] lg:mt-0">
            {plural(row.counts.students, "student")}, {plural(row.counts.applications, "application")}
            <span className="block text-muted-foreground">
              {plural(row.counts.sessions, "class", "classes")} · {plural(row.counts.modules, "module")}
            </span>
          </span>
        </Link>

        {canWrite ? (
          <span className="mt-2.5 flex flex-wrap items-center gap-1.5 lg:mt-0 lg:justify-self-end">
            <Link
              href={`/admin/cohorts/${row.id}`}
              className="press inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-semibold text-heading no-underline hover:border-accent"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
              Edit
            </Link>
            <CohortArchive id={row.id} name={row.name} archived={Boolean(row.archivedAt)} variant="row" />
          </span>
        ) : (
          <span className="sr-only">Read-only for reviewers</span>
        )}
      </div>
    </li>
  );
}
