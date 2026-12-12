import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, CalendarClock } from "lucide-react";
import { CohortEditor, type CohortDraft } from "@/components/admin/cohort-editor";
import { Note } from "@/components/ui/empty";
import { cohortForYear } from "@/lib/services/admin-cohorts";
import { requireRole } from "@/lib/session";
import { watDayKey } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "New cohort · School of Biodiversity",
};

/** Lagos calendar arithmetic: the programme's dates are Lagos dates, never UTC ones. */
function shiftDay(dayKey: string, days: number) {
  const date = new Date(`${dayKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function shiftMonth(dayKey: string, months: number) {
  const [year, month, day] = dayKey.split("-").map(Number);
  // Clamping the day avoids 31 Jan + 1 month becoming 3 Mar.
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  const date = new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)));
  return date.toISOString().slice(0, 10);
}

function asLagosInstant(dayKey: string, clock = "00:00") {
  return new Date(`${dayKey}T${clock}:00+01:00`).toISOString();
}

/**
 * A nine-month programme that starts at the top of a month, with applications closing a
 * fortnight before the first class so the office has time to review. These are prefilled
 * suggestions, not defaults the office is bound by — every field is editable and the
 * script-free rule is that a date is only ever written by a person.
 */
async function suggestions(): Promise<CohortDraft> {
  const today = watDayKey(new Date());
  const firstOfThisMonth = shiftDay(today, 1 - Number(today.slice(8, 10)));
  const starts = shiftMonth(firstOfThisMonth, 2);
  const ends = shiftMonth(starts, 9);
  const closes = shiftDay(starts, -14);
  const opens = shiftDay(today, 1);
  // The academic year is the year the classes *start* in, which in November or December
  // is not the year today sits in. Prefilling today's year would fail the form's own rule.
  const year = Number(starts.slice(0, 4));

  return {
    name: `Cohort C${year}`,
    year,
    status: "draft",
    startsAt: asLagosInstant(starts),
    endsAt: asLagosInstant(ends),
    regOpenAt: asLagosInstant(opens),
    regCloseAt: asLagosInstant(closes, "23:59"),
    // Tokens, not the prefilled year: an admin who changes the academic year after this
    // form loads would otherwise mint SOB/C2027/… for 2030 students.
    idFormat: "SOB/C{year}/{seq:3}",
    certSerialFormat: "SOB-{year}-{seq:3}",
  };
}

export default async function NewCohortPage() {
  // Not requireStaff: a reviewer reads cohorts but may not create one, and the redirect
  // lands them back on /admin rather than on a form that would refuse them.
  await requireRole("admin", "super_admin");

  const draft = await suggestions();
  const rival = await cohortForYear(draft.year);

  return (
    <div className="mx-auto max-w-[62rem] space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[1.45rem] leading-tight">New cohort</h1>
        <Link
          href="/admin/cohorts"
          className="press md:ml-auto inline-flex h-10 items-center gap-2 rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading no-underline hover:border-accent"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          All cohorts
        </Link>
      </div>

      <Note
        tone="info"
        icon={<CalendarClock className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
      >
        Save it as a <strong>draft</strong> first. Nothing goes public until the status is{" "}
        <strong>open</strong>, and the application window you type here is printed on the form
        applicants read and quoted back in their acknowledgement email.
      </Note>

      {rival ? (
        <Note tone="warn">
          A cohort already exists for {draft.year} — “{rival.name}”. One cohort per year is enforced by the
          database, so change the year or edit{" "}
          <Link href={`/admin/cohorts/${rival._id}`} className="font-semibold text-accent-strong underline">
            that cohort
          </Link>{" "}
          instead.
        </Note>
      ) : null}

      <CohortEditor initial={draft} mode="create" backHref="/admin/cohorts" />
    </div>
  );
}
