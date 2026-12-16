import Link from "next/link";
import {
  CalendarClock,
  CircleCheck,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Inbox,
  Users,
} from "lucide-react";
import { Art, Sparkle } from "@/components/illustration";
import { EditAssessmentButton, NewAssessmentButton } from "@/components/admin/assessment-sheet";
import { seedFromAssessment } from "@/lib/assessment-draft";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty, Note } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneStyle, type Tone } from "@/components/ui/tint";
import { pageOf, paginate } from "@/lib/pagination";
import { requireStaff } from "@/lib/session";
import { listCohorts, resolveCohortId } from "@/lib/services/admin-cohorts";
import { attemptsStartedBy, bankTotals } from "@/lib/services/assessment-admin";
import { collections } from "@/lib/db/collections";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assessments & papers" };

const KIND_LABEL: Record<string, string> = {
  quarter_1: "First assessment",
  quarter_2: "Second assessment",
  final: "Final exam",
};

const STATUS_TONE: Record<string, "success" | "info" | "warn" | "danger" | "neutral" | "gold"> = {
  draft: "neutral",
  scheduled: "info",
  open: "warn",
  closed: "success",
  archived: "danger",
};

const TINT_TONE: Record<string, Tone> = {
  draft: "clay",
  scheduled: "water",
  open: "gold",
  closed: "leaf",
  archived: "berry",
};

const day = (date: Date) => formatWat(date, { day: "numeric", month: "short", year: "numeric" });
const clock = (date: Date) => formatWat(date, { hour: "2-digit", minute: "2-digit" });

const PAGE_SIZE = 10;

export default async function AdminAssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; view?: string; layout?: string; page?: string }>;
}) {
  await requireStaff();
  const params = await searchParams;
  const layout = viewOf(params.layout);

  const [cohorts, cohortId] = [await listCohorts(20), await resolveCohortId(params.cohort?.trim())];

  const href = (over: Partial<{ cohort: string | null; view: string | null; layout: ViewMode; page: number | null }>) => {
    const next = new URLSearchParams();
    const cohort = over.cohort !== undefined ? over.cohort : cohortId ? String(cohortId) : null;
    const view = over.view !== undefined ? over.view : params.view ?? null;
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    const nextPage = over.page !== undefined ? over.page : pageOf(params.page);
    if (cohort) next.set("cohort", cohort);
    if (view && view !== "all") next.set("view", view);
    if (nextLayout === "cards") next.set("layout", "cards");
    if (nextPage && nextPage > 1) next.set("page", String(nextPage));
    const query = next.toString();
    return query ? `/admin/assessments?${query}` : "/admin/assessments";
  };

  if (!cohortId) {
    return (
      <Empty
        icon={<Users />}
        title="No cohort to write a paper for"
        hint="Papers belong to a cohort. Create the cohort, attach admitted students to it, then build its two quarterly assessments and the final exam here."
        action={
          <Link
            href="/admin/cohorts/new"
            className="press inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline transition-colors hover:border-accent"
          >
            Create a cohort
          </Link>
        }
      />
    );
  }

  const { assessments } = await collections();
  const papers = await assessments
    .find({ cohortId })
    .sort({ openAt: 1 })
    .limit(60)
    .toArray();

  const ids = papers.map((row) => row._id!).filter(Boolean);
  const [totals, started] = await Promise.all([bankTotals(ids), attemptsStartedBy(ids)]);

  const now = new Date();
  const filteredPapers =
    params.view === "live"
      ? papers.filter((row) => row.status === "open" && row.openAt <= now && now <= row.closeAt)
      : params.view === "ahead"
        ? papers.filter((row) => row.status !== "archived" && row.closeAt > now)
        : papers;
  const paged = paginate(filteredPapers, pageOf(params.page), PAGE_SIZE);
  const visible = paged.rows;

  const openNow = papers.filter((row) => row.status === "open" && row.openAt <= now && now <= row.closeAt);
  const awaitingBank = papers.filter((row) => (totals.get(String(row._id))?.questions ?? 0) === 0);
  const attemptsTotal = ids.reduce((sum, id) => sum + (started.get(String(id)) ?? 0), 0);
  const selectedCohort = cohorts.find((row) => String(row._id) === String(cohortId)) ?? null;

  return (
    <div className="space-y-5">
      <section className="lift relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
        <Sparkle className="right-[28%] top-5 h-3.5 w-3.5" />
        <div className="relative z-10 max-w-[52ch]">
          <p className="eyebrow">Assessment</p>
          <h1 className="mt-1.5 text-[1.6rem] leading-tight">Assessments &amp; papers</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {selectedCohort
              ? `${selectedCohort.name} · ${selectedCohort.year}. Each paper carries its own window, clock, pass mark and question bank. Marks reach the student portal only on the release date you set.`
              : "Pick a cohort to write its quarterly assessments and final exam."}
          </p>
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-4 top-1/2 hidden h-[150px] w-[150px] -translate-y-1/2 text-chroma-leaf-soft lg:block lg:right-2"
        >
          <Art art="data" />
        </span>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Papers on file"
          value={papers.length}
          foot={papers.length === 0 ? "Nothing written for this cohort yet" : "Draft through archived, capped at the 60 oldest windows"}
          tone="leaf"
          icon={FileText}
        />
        <Stat
          label="Open right now"
          value={openNow.length}
          foot={
            openNow.length > 0
              ? `Closing soonest ${day(new Date(Math.min(...openNow.map((row) => row.closeAt.getTime()))))} UTC+1`
              : "No student can start a paper at this moment"
          }
          tone={openNow.length > 0 ? "gold" : "clay"}
          icon={ClipboardCheck}
          emphasis={openNow.length > 0}
        />
        <Stat
          label="Banks still empty"
          value={awaitingBank.length}
          foot={
            awaitingBank.length === 0
              ? "Every paper has questions behind it"
              : "A paper with no questions grades everyone at zero — fill the bank before opening it"
          }
          tone={awaitingBank.length > 0 ? "berry" : "moss"}
          icon={Inbox}
        />
        <Stat
          label="Attempts started"
          value={attemptsTotal}
          foot={
            attemptsTotal === 0
              ? "Nobody has sat a paper from this cohort yet"
              : "Includes attempts still in progress — open a paper for its own sheet"
          }
          tone="water"
          icon={GraduationCap}
        />
      </div>

      <Card className="p-5">
        <CardHeader className="mb-4 flex-wrap gap-3">
          <CardTitle>Papers</CardTitle>
          <div className="md:ml-auto flex flex-wrap items-center gap-2">
            <ViewToggle view={layout} hrefFor={(next) => href({ layout: next, page: null })} label="Papers layout" />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: "all", label: "Everyone" },
              { key: "live", label: "Open now" },
              { key: "ahead", label: "Still running" },
            ].map((chip) => {
              const active = (params.view ?? "all") === chip.key;
              return (
                <Link
                  key={chip.key}
                  href={href({ view: chip.key === "all" ? null : chip.key, page: null })}
                  aria-current={active ? "true" : undefined}
                  className={`press inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                    active
                      ? "border-accent bg-accent text-accent-contrast"
                      : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                  }`}
                >
                  {chip.label}
                </Link>
              );
            })}
          </div>
        </CardHeader>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="mr-1 shrink-0 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Cohort
            </span>
            {cohorts.map((cohort) => {
              const active = String(cohort._id) === String(cohortId);
              return (
                <Link
                  key={String(cohort._id)}
                  href={href({ cohort: active ? null : String(cohort._id), view: null, page: null })}
                  aria-current={active ? "true" : undefined}
                  className={`press inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition-colors ${
                    active
                      ? "border-accent bg-accent text-accent-contrast"
                      : "border-border bg-surface text-muted-foreground hover:border-accent hover:text-heading"
                  }`}
                >
                  <span className="min-w-0 truncate">{cohort.name}</span>
                  <span className="shrink-0 text-[11px] opacity-80">{cohort.year}</span>
                </Link>
              );
            })}
            {cohorts.length === 0 ? (
              <Link href="/admin/cohorts/new" className="text-[12px] text-muted-foreground no-underline underline-offset-4 hover:text-heading hover:underline">
                No cohorts yet — create one
              </Link>
            ) : null}
          </div>
          <NewAssessmentButton cohortId={String(cohortId)} />
        </div>

        {papers.length === 0 ? (
          <Empty
            className="mt-4"
            icon={<CalendarClock />}
            title="This cohort has no papers yet"
            hint="Create the first assessment, add its question bank, then move it from draft to scheduled so students can see it coming. The final exam counts double either quarterly paper, so give it the longer window."
          />
        ) : visible.length === 0 ? (
          <Empty
            className="mt-4"
            icon={<ClipboardCheck />}
            title={params.view === "live" ? "No paper is open at this moment" : "Nothing still running"}
            hint={
              params.view === "live"
                ? "Switch back to the full list to see drafts, scheduled windows and closed papers."
                : "Every window on this cohort has passed. The full list keeps them for the record."
            }
            action={
              <Link
                href={href({ view: null })}
                className="press inline-flex h-10 items-center rounded-xl border border-border bg-surface px-4 text-[13px] font-semibold text-heading no-underline transition-colors hover:border-accent"
              >
                Show all papers
              </Link>
            }
          />
        ) : layout === "cards" ? (
          <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {visible.map((row) => {
              const id = String(row._id);
              const bank = totals.get(id) ?? { questions: 0, marks: 0 };
              const sat = started.get(id) ?? 0;
              const tone = TINT_TONE[row.status] ?? "moss";
              const live = row.status === "open" && row.openAt <= now && now <= row.closeAt;
              return (
                <li key={id} style={toneStyle(tone)} className="tint-card p-3.5">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/assessments/${id}`}
                      className="block min-w-0 text-[13.5px] font-semibold text-heading no-underline hover:underline"
                    >
                      <span className="block truncate">{row.title}</span>
                    </Link>
                    <span className="tint-muted block truncate text-[11.5px]">
                      {row.durationMinutes} min · pass {row.passMark}% · marks out {day(row.publishResultsAt)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="tint-chip inline-flex max-w-full min-w-0 items-center truncate rounded-full px-2.5 py-0.5 text-[11.5px] font-bold">
                      {KIND_LABEL[row.kind] ?? row.kind}
                    </span>
                    <Badge tone={STATUS_TONE[row.status] ?? "neutral"}>{row.status}</Badge>
                    {live ? (
                      <span className="tint-solid inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                        Live
                      </span>
                    ) : null}
                  </div>
                  <p className="tint-muted mt-2 text-[11.5px] leading-snug">
                    {day(row.openAt)} {clock(row.openAt)} → {day(row.closeAt)} {clock(row.closeAt)}
                  </p>
                  <p className="tint-muted mt-1 text-[11.5px]">
                    {bank.questions} Q · {bank.marks} marks · {sat} started
                  </p>
                  <div className="mt-2.5">
                    <EditAssessmentButton seed={seedFromAssessment(row)} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <DataTable
            className="mt-4"
            label="Assessment papers"
            columns={[
              { label: "Paper", className: "min-w-[14rem]" },
              { label: "Counts for" },
              { label: "Window (UTC+1)" },
              { label: "Bank" },
              { label: "Attempts" },
              { label: "Status" },
            ]}
            rows={visible.map((row) => {
              const id = String(row._id);
              const bank = totals.get(id) ?? { questions: 0, marks: 0 };
              const sat = started.get(id) ?? 0;
              const live = row.status === "open" && row.openAt <= now && now <= row.closeAt;
              return {
                cells: [
                  {
                    node: (
                      <Link href={`/admin/assessments/${id}`} className="block min-w-0 no-underline">
                        <span className="block max-w-[20rem] truncate text-[13px] font-semibold text-heading hover:underline">
                          {row.title}
                        </span>
                        <span className="block truncate text-[11.5px] text-muted-foreground">
                          {row.durationMinutes} min · pass {row.passMark}% · marks out {day(row.publishResultsAt)}
                        </span>
                      </Link>
                    ),
                  },
                  {
                    node: (
                      <span className="inline-flex max-w-full min-w-0 items-center truncate rounded-full bg-neutral-soft px-2.5 py-0.5 text-[11.5px] font-bold text-heading">
                        {KIND_LABEL[row.kind] ?? row.kind}
                      </span>
                    ),
                  },
                  {
                    node: (
                      <span className="whitespace-nowrap text-[11.5px] leading-snug text-muted-foreground">
                        <span className="block">
                          {day(row.openAt)} {clock(row.openAt)} →
                        </span>
                        <span className="block">
                          {day(row.closeAt)} {clock(row.closeAt)}
                        </span>
                      </span>
                    ),
                  },
                  {
                    node: (
                      <span className="whitespace-nowrap text-[13px] font-bold tabular-nums text-heading">
                        {bank.questions} Q
                        <span className="block text-[11px] font-normal text-muted-foreground">{bank.marks} marks</span>
                      </span>
                    ),
                  },
                  {
                    node: (
                      <span className="whitespace-nowrap text-[13px] font-bold tabular-nums text-heading">
                        {sat}
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          {sat === 0 ? "none yet" : "started"}
                        </span>
                      </span>
                    ),
                  },
                  {
                    node: (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={STATUS_TONE[row.status] ?? "neutral"}>{row.status}</Badge>
                        {live ? <Badge tone="success">Live</Badge> : null}
                        <EditAssessmentButton seed={seedFromAssessment(row)} />
                      </div>
                    ),
                  },
                ],
              };
            })}
          />
        )}

        <Pager
          page={paged.page}
          pages={paged.pages}
          total={paged.total}
          noun={paged.total === 1 ? "paper" : "papers"}
          hrefFor={(next) => href({ page: next })}
        />
      </Card>

      {awaitingBank.length > 0 ? (
        <Note tone="warn" icon={<Inbox className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />}>
          {awaitingBank.length} paper{awaitingBank.length === 1 ? "" : "s"} on this cohort{" "}
          {awaitingBank.length === 1 ? "has" : "have"} no questions yet. A student who opens an empty bank
          submits nothing and is graded zero — open the paper and fill the bank before changing its
          visibility.
        </Note>
      ) : null}
    </div>
  );
}
