import Link from "next/link";
import { CircleCheck, CircleExclamationPoint, IdCard, ShieldCheck, Users } from "lucide-react";
import { Art } from "@/components/illustration";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { toneText, toneFor, toneStyle, type Tone } from "@/components/ui/tint";
import { ResultsControls } from "@/components/admin/results-controls";
import { pageOf, paginate } from "@/lib/pagination";
import { requireStaff } from "@/lib/session";
import { listCohorts, resolveCohortId } from "@/lib/services/admin-cohorts";
import {
  GRADE_BANDS,
  PASS_PERCENT,
  WEIGHTS,
  cohortResults,
  distribution,
  resultsPublicationGate,
} from "@/lib/services/results";
import { listRoster } from "@/lib/services/roster";
import { formatWat, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Results" };

/** Bands are stable, so the colour of an A is the colour of an A everywhere. */
const GRADE_TONE: Record<string, Tone> = {
  A: "leaf",
  B: "moss",
  C: "water",
  D: "gold",
  E: "clay",
  F: "berry",
};

const PART_LABEL: Array<{ key: keyof typeof WEIGHTS; label: string }> = [
  { key: "firstAssessment", label: "First assessment" },
  { key: "secondAssessment", label: "Second assessment" },
  { key: "finalExam", label: "Final exam" },
  { key: "assignmentAverage", label: "Assignments" },
  { key: "attendance", label: "Attendance" },
];

export default async function AdminResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; view?: string; layout?: string; page?: string }>;
}) {
  await requireStaff();
  const params = await searchParams;
  const layout = viewOf(params.layout);

  /* Unlike the roster, results are always a per-cohort act: falling back to the
     current cohort is the correct read here, not a surprise. */
  const [cohorts, cohortId] = [await listCohorts(), await resolveCohortId(params.cohort)];
  if (!cohortId) {
    return (
      <Empty
        icon={<Users />}
        title="No cohort to grade yet"
        hint="Results are computed per cohort. Create one, attach admitted students to it, and the records build themselves from graded papers, returned assignments and attendance."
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

  const [rows, gate, roster] = await Promise.all([
    cohortResults(cohortId),
    resultsPublicationGate(cohortId),
    // Only the counts matter here; pageSize keeps the read bounded.
    listRoster({ cohortId, page: 1, pageSize: 5 }),
  ]);
  const cohort = cohorts.find((row) => String(row._id) === String(cohortId));
  const cohortName = cohort?.name ?? "this cohort";

  const released = rows.filter((row) => row.published);
  const passed = rows.filter((row) => row.view.passed);
  const eligible = rows.filter((row) => row.view.certificateEligible);
  const bands = distribution(rows.map((row) => row.view));
  const peak = Math.max(1, ...bands.map((band) => band.count));
  const only = params.view === "watch"
    ? rows.filter((row) => !row.view.passed || row.view.parts.finalExam === null)
    : params.view === "released"
      ? released
      : rows;
  const paged = paginate(only, pageOf(params.page), 20);

  const hrefFor = (over: { view?: string | null; layout?: ViewMode; page?: number | null }) => {
    const next = new URLSearchParams();
    next.set("cohort", cohortId.toHexString());
    const wanted = over.view !== undefined ? over.view : (params.view ?? "all");
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    const nextPage = over.page !== undefined ? over.page : pageOf(params.page);
    if (wanted && wanted !== "all") next.set("view", wanted);
    if (nextLayout === "cards") next.set("layout", "cards");
    if (nextPage && nextPage > 1) next.set("page", String(nextPage));
    return `/admin/results?${next.toString()}`;
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Records computed"
          value={rows.length}
          foot={
            rows.length === 0
              ? "Nothing computed for this cohort yet"
              : `${roster.counts.total} student${roster.counts.total === 1 ? "" : "s"} on the register`
          }
          tone="leaf"
          icon={IdCard}
        />
        <Stat
          label="Released to students"
          value={released.length}
          foot={
            gate.reached
              ? `The gate opened ${gate.at ? relativeTime(gate.at) : "on schedule"}`
              : `Nothing is visible to students until ${gate.label}`
          }
          tone="gold"
          icon={ShieldCheck}
          emphasis={!gate.reached && rows.length > 0}
        />
        <Stat
          label={`At or above ${PASS_PERCENT}%`}
          value={passed.length}
          foot={
            rows.length
              ? `${Math.round((passed.length / rows.length) * 100)}% of computed records — the pass mark is fixed at ${PASS_PERCENT}`
              : "No records to measure yet"
          }
          tone="water"
          icon={CircleCheck}
        />
        <Stat
          label="Certificate-ready"
          value={eligible.length}
          foot={
            eligible.length === 0
              ? "Needs a pass and a sat final exam"
              : `${rows.length - eligible.length} short of a serial — issue from the certificates screen`
          }
          tone={eligible.length > 0 ? "moss" : "clay"}
          icon={CircleExclamationPoint}
          href="/admin/certificates"
        />
      </div>

      <ResultsControls
        cohortId={cohortId.toHexString()}
        cohortName={cohortName}
        gate={{ reached: gate.reached, label: gate.label, at: gate.at ? gate.at.toISOString() : null }}
        releasedCount={released.length}
        computedCount={rows.length}
      />


      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <CardHeader className="mb-3 flex-wrap gap-3">
            <CardTitle>Grade spread</CardTitle>
            <div className="md:ml-auto flex flex-wrap items-center gap-2">
              <ViewToggle view={layout} hrefFor={(next) => hrefFor({ layout: next, page: null })} label="Results layout" />
            </div>
            <div className="flex gap-1.5">
              {[
                { key: "all", label: "Everyone" },
                { key: "released", label: "Released" },
                { key: "watch", label: "Needs attention" },
              ].map((chip) => {
                const active = (params.view ?? "all") === chip.key;
                return (
                  <Link
                    key={chip.key}
                    href={hrefFor({ view: chip.key === "all" ? null : chip.key, page: null })}
                    aria-pressed={active}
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

          {rows.length === 0 ? (
            <Empty
              icon={<IdCard />}
              title="No records computed"
              hint="Use Compute only above to build the records without telling anyone. Nothing reaches a student until the release date arrives and the row is marked published."
            />
          ) : only.length === 0 ? (
            <Empty
              icon={<CircleCheck />}
              title={params.view === "released" ? "Nothing released yet" : "Nobody needs attention"}
              hint={
                params.view === "released"
                  ? `Every row is still held back until ${gate.label}.`
                  : "Every computed record passed and sat the final exam. That is a good day."
              }
            />
          ) : (
            <>
              <ul className="mb-4 grid gap-1.5">
                {bands.map((band) => {
                  const tone = bandTone(band.band);
                  return (
                    <li key={band.band} className="flex items-center gap-2.5">
                      <span className="w-14 shrink-0 text-[11.5px] font-bold tabular-nums text-muted-foreground">
                        {band.band}
                      </span>
                      <span className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-neutral-soft">
                        <span
                          className={`${toneText(tone)} block h-full rounded-full bg-current transition-[width] duration-500`}
                          style={{ width: `${Math.max(band.count === 0 ? 0 : 4, (band.count / peak) * 100)}%` }}
                        />
                      </span>
                      <span className="w-8 shrink-0 text-right text-[12px] font-bold tabular-nums text-heading">
                        {band.count}
                      </span>
                    </li>
                  );
                })}
              </ul>

              {layout === "cards" ? (
                <ul className="mb-2 grid gap-2.5 sm:grid-cols-2">
                  {paged.rows.map((row, index) => {
                    const tone = toneFor(row.regId, index);
                    return (
                      <li key={row.view.id}>
                        <Link
                          href={`/admin/students/${encodeURIComponent(row.userId)}`}
                          style={toneStyle(tone)}
                          className="lift tint-card press block p-3.5 no-underline"
                        >
                          <span className="flex items-start justify-between gap-2">
                            <span className="min-w-0">
                              <span className="block truncate text-[13.5px] font-semibold">{row.regId}</span>
                              <span className="tint-muted block truncate text-[11.5px]">
                                {row.view.certificateEligible
                                  ? "Certificate-eligible"
                                  : row.view.passed
                                    ? "Passed, exam missing"
                                    : "Below the pass mark"}
                              </span>
                            </span>
                            <span className="shrink-0 text-[15px] font-bold tabular-nums">{row.view.overall}%</span>
                          </span>
                          <span className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="tint-solid inline-flex rounded-full px-2.5 py-0.5 text-[11.5px] font-bold">
                              {row.view.grade}
                            </span>
                            <span className="tint-muted text-[11px]">{row.view.award}</span>
                            {row.published ? (
                              <span className="tint-solid ml-auto inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                                Live
                              </span>
                            ) : (
                              <span className="tint-chip ml-auto inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold">
                                Held
                              </span>
                            )}
                          </span>
                          <span className="tint-muted mt-2 block truncate text-[11.5px]">
                            {componentSummary(row.view.parts)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <DataTable
                  label="Student results"
                  columns={[
                    { label: "Student", className: "min-w-[10rem]" },
                    { label: "Overall" },
                    { label: "Grade" },
                    { label: "Components", className: "min-w-[12rem]" },
                    { label: "Release" },
                  ]}
                  rows={paged.rows.map((row) => ({
                    cells: [
                      {
                        node: (
                          <Link
                            href={`/admin/students/${encodeURIComponent(row.userId)}`}
                            className="block min-w-0 no-underline"
                          >
                            <span className="block truncate text-[13px] font-semibold text-heading hover:underline">
                              {row.regId}
                            </span>
                            <span className="block truncate text-[11.5px] text-muted-foreground">
                              {row.view.certificateEligible
                                ? "Certificate-eligible"
                                : row.view.passed
                                  ? "Passed, exam missing"
                                  : "Below the pass mark"}
                            </span>
                          </Link>
                        ),
                      },
                      {
                        node: (
                          <span className="text-[14px] font-bold tabular-nums text-heading">{row.view.overall}%</span>
                        ),
                      },
                      {
                        node: (
                          <span className="whitespace-nowrap">
                            <span className="inline-flex rounded-full bg-accent px-2.5 py-0.5 text-[11.5px] font-bold text-accent-contrast">
                              {row.view.grade}
                            </span>
                            <span className="mt-1 block text-[11px] text-muted-foreground">{row.view.award}</span>
                          </span>
                        ),
                      },
                      {
                        node: (
                          <span className="block max-w-[16rem] truncate text-[11.5px] text-muted-foreground">
                            {componentSummary(row.view.parts)}
                          </span>
                        ),
                      },
                      {
                        node: <Badge tone={row.published ? "success" : "neutral"}>{row.published ? "Live" : "Held"}</Badge>,
                      },
                    ],
                  }))}
                />
              )}
              <Pager
                className="mb-2"
                page={paged.page}
                pages={paged.pages}
                total={paged.total}
                noun={paged.total === 1 ? "record" : "records"}
                hrefFor={(next) => hrefFor({ page: next })}
              />
            </>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>How the overall is built</CardTitle>
            </CardHeader>
            <ul className="space-y-2">
              {PART_LABEL.map((part) => (
                <li key={part.key} className="flex items-baseline justify-between gap-3 text-[12.5px]">
                  <span className="min-w-0 truncate text-fg">{part.label}</span>
                  <span className="shrink-0 font-bold tabular-nums text-heading">
                    {WEIGHTS[part.key]}%
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
              A component the student has no score for counts as zero rather than dropping out of the
              average — skipping a paper quietly would otherwise hand them a full mark for it.
            </p>
          </Card>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Bands</CardTitle>
            </CardHeader>
            <ul className="space-y-1.5">
              {GRADE_BANDS.map((band) => (
                <li key={band.grade} className="flex items-center gap-2.5 text-[12.5px]">
                  <span
                    className="tint-chip inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11.5px] font-bold"
                    style={toneStyle(GRADE_TONE[band.grade] ?? "moss")}
                  >
                    {band.grade}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-fg">{band.award}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {band.min === 0 ? `below ${GRADE_BANDS[GRADE_BANDS.length - 2]!.min}` : `${band.min}+`}
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3.5 text-[12px] leading-relaxed text-muted-foreground">
            <Art art="data" className="h-9 w-9 shrink-0" />
            <p className="min-w-0">
              Computing and releasing are separate on purpose. Running the job a week early leaves
              every row in the database marked held, so an impatient office cannot leak marks by
              pressing a button. The release date is{" "}
              {gate.at ? formatWat(gate.at, { day: "numeric", month: "long", year: "numeric" }) : gate.label}.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function bandTone(band: string): Tone {
  const from = Number.parseInt(band, 10);
  if (Number.isNaN(from)) return "moss";
  if (from >= 90) return "leaf";
  if (from >= 80) return "leaf";
  if (from >= 70) return "moss";
  if (from >= 60) return "water";
  if (from >= 50) return "gold";
  if (from >= 45) return "clay";
  return "berry";
}

function componentSummary(parts: {
  firstAssessment: number | null;
  secondAssessment: number | null;
  finalExam: number | null;
  assignmentAverage: number | null;
  attendancePercent: number | null;
}) {
  const bits: Array<[string, number | null]> = [
    ["Q1", parts.firstAssessment],
    ["Q2", parts.secondAssessment],
    ["Exam", parts.finalExam],
    ["CW", parts.assignmentAverage],
    ["At", parts.attendancePercent],
  ];
  return bits
    .map(([label, value]) => `${label} ${value === null ? "—" : Math.round(value)}`)
    .join(" · ");
}
