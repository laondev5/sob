import Link from "next/link";
import { ObjectId } from "mongodb";
import {
  ArrowLeft,
  Award,
  CircleCheck,
  CircleX,
  Clock,
  Download,
  FileText,
  Hourglass,
  Inbox,
  Lock,
  Paperclip,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, Pager, ViewToggle, viewOf, type ViewMode } from "@/components/ui/data-view";
import { Empty, Note } from "@/components/ui/empty";
import { GradingRow } from "@/components/admin/grading-row";
import { Stat } from "@/components/ui/stat";
import { toneSoft, toneStyle, type Tone } from "@/components/ui/tint";
import { pageOf, paginate } from "@/lib/pagination";
import { requireStaff } from "@/lib/session";
import { assignmentRoster, LATE_GRACE_MS } from "@/lib/services/assignments";
import { collections } from "@/lib/db/collections";
import { formatWat, initials, relativeTime } from "@/lib/utils";

/** Marks are returned to students as they are saved, so the screen is always a live read. */
export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

const STATES = ["all", "ungraded", "graded", "late"] as const;
type State = (typeof STATES)[number];

const STATE_LABEL: Record<string, string> = {
  submitted: "Awaiting a mark",
  late: "Late, awaiting a mark",
  graded: "Marked",
  returned: "Returned",
};

export default async function AdminAssignmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ state?: string; q?: string; page?: string; layout?: string }>;
}) {
  await requireStaff();
  const { id } = await params;
  const query = await searchParams;
  const layout = viewOf(query.layout);

  const roster = await assignmentRoster(id);
  if (!roster?.assignment) {
    return (
      <div className="space-y-5">
        <BackLink />
        <Empty
          icon={<FileText />}
          title="That assignment is not on the marking queue"
          hint="It may have been deleted, or the link came from an older cohort. Open the queue to see what is still live."
        />
      </div>
    );
  }
  const assignment = roster.assignment;

  const state: State = STATES.includes(query.state as State) ? (query.state as State) : "all";
  const q = query.q?.trim() ?? "";

  const now = new Date();
  const graceClosed = now.getTime() > assignment.dueAt.getTime() + LATE_GRACE_MS;

  const filtered = roster.rows.filter((row) => {
    if (state === "ungraded" && row.status === "graded") return false;
    if (state === "graded" && row.status !== "graded") return false;
    if (state === "late" && row.status !== "late") return false;
    if (!q) return true;
    const needle = q.toLowerCase();
    return (
      row.name.toLowerCase().includes(needle) ||
      row.email.toLowerCase().includes(needle) ||
      row.regId.toLowerCase().includes(needle)
    );
  });

  const paged = paginate(filtered, pageOf(query.page), PAGE_SIZE);
  const safePage = paged.page;
  const pages = paged.pages;
  const rows = paged.rows;

  const ungraded = roster.rows.filter((row) => row.status !== "graded").length;
  const lateCount = roster.rows.filter((row) => row.status === "late").length;
  const marked = roster.rows
    .filter((row) => row.status === "graded" && row.mark !== null)
    .reduce((sum, row) => sum + (row.mark ?? 0), 0);
  const markedCount = roster.rows.filter((row) => row.status === "graded").length;

  /* One bounded read for the missing list: active enrolments minus the userIds
     that submitted. Never a query per student. */
  const { enrollments, submissions, students } = await collections();  const submittedIds = new Set(roster.rows.map((row) => row.userId));
  const enrolled = await enrollments
    .find({ cohortId: assignment.cohortId, status: "active" })
    .project<{ userId: string; name: string; email: string }>({ _id: 0, userId: 1, name: 1, email: 1 })
    .limit(500)
    .toArray();
  const missing = enrolled.filter((row) => !submittedIds.has(row.userId));

  const regByUser = new Map(
    enrolled.length > 0
      ? (
          await students
            .find({ userId: { $in: enrolled.map((row) => row.userId) } })
            .project<{ userId: string; regId: string }>({ _id: 0, userId: 1, regId: 1 })
            .limit(500)
            .toArray()
        ).map((row) => [row.userId, row.regId])
      : [],
  );

  let moduleLabel = "Programme-wide assignment";
  if (assignment.moduleId && ObjectId.isValid(String(assignment.moduleId))) {
    const { modules } = await collections();
    const mod = await modules.findOne({ _id: new ObjectId(String(assignment.moduleId)) });
    if (mod) moduleLabel = `Module ${String(mod.position).padStart(2, "0")} · ${mod.title}`;
  }

  const href = (
    over: Partial<{ state: State | null; q: string | null; page: number | null; layout: ViewMode }>,
  ) => {
    const next = new URLSearchParams();
    const nextState = over.state !== undefined ? over.state : state;
    const nextQ = over.q !== undefined ? over.q : q;
    const nextPage = over.page !== undefined ? over.page : safePage;
    const nextLayout = over.layout !== undefined ? over.layout : layout;
    if (nextState && nextState !== "all") next.set("state", nextState);
    if (nextQ) next.set("q", nextQ);
    if (nextPage && nextPage > 1) next.set("page", String(nextPage));
    if (nextLayout === "cards") next.set("layout", "cards");
    const search = next.toString();
    return search ? `/admin/assignments/${id}?${search}` : `/admin/assignments/${id}`;
  };

  const average = markedCount > 0 ? Math.round((marked / (markedCount * assignment.marks)) * 100) : null;
  const files = rows.reduce((sum, row) => sum + row.uploads.length, 0);

  /* `assignmentRoster` stops at the metadata a queue needs. Answer text is fetched
     for the page being rendered only, so no unbounded essay load happens on a big
     roster and nothing crosses into a client component. */
  const bodyById = new Map(
    rows.length > 0
      ? (
          await submissions
            .find({ _id: { $in: rows.map((row) => new ObjectId(row.id)) } })
            .project<{ _id?: ObjectId; text: string }>({ _id: 1, text: 1 })
            .toArray()
        ).map((doc) => [String(doc._id), doc.text])
      : [],
  );

  return (
    <div className="space-y-5">
      <BackLink />

      <section
        style={toneStyle(ungraded > 0 ? "gold" : "moss")}
        className="lift tint-card rounded-[24px] p-5 sm:p-6"
      >
        <p className="tint-muted text-[11px] font-bold uppercase tracking-[0.14em]">{moduleLabel}</p>
        <h1 className="mt-2 break-words font-display text-[1.45rem] leading-tight sm:text-[1.7rem]">
          {assignment.title}
        </h1>
        <p className="tint-muted mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
          <span>{assignment.marks} marks</span>
          <span>{assignment.maxUploads > 0 ? `Up to ${assignment.maxUploads} files` : "Written answer only"}</span>
          <span>{assignment.status === "closed" ? "Closed early" : graceClosed ? "Grace window closed" : "Grace window open"}</span>
        </p>
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="min-w-0 p-5">
          <CardHeader className="mb-3">
            <CardTitle>The brief</CardTitle>
            <span className="text-[11.5px] text-muted-foreground">
              {ungraded > 0 ? `${ungraded} awaiting a mark` : "All marked"}
            </span>
          </CardHeader>
          <p className="break-words text-[13px] leading-relaxed text-fg">
            {assignment.brief.length > 900
              ? `${assignment.brief.slice(0, 900).trimEnd()}…`
              : assignment.brief}
          </p>
        </Card>

        <div className="min-w-0 space-y-4">
          <Note tone={graceClosed ? "warn" : "info"} icon={<Hourglass className="h-4 w-4" />}>
            {graceClosed
              ? `The deadline and the two-day grace window have both passed. Nothing new can arrive for this paper${
                  ungraded > 0
                    ? `, and ${ungraded} submission${ungraded === 1 ? "" : "s"} still carry no mark — those students count as zero on coursework until you return them.`
                    : ". Every submission is marked."
                }`
              : `Late work is accepted until ${formatWat(new Date(assignment.dueAt.getTime() + LATE_GRACE_MS), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} UTC+1 and is recorded as late on the student's row rather than hidden.`}
          </Note>

          {missing.length > 0 ? (
            <Note tone={graceClosed ? "danger" : "info"} icon={<Users className="h-4 w-4" />}>
              {`${missing.length} active student${missing.length === 1 ? "" : "s"} in this cohort have no submission at all. `}
              {graceClosed
                ? "The window is closed, so they have no coursework mark to compute from — only reopening the paper changes that."
                : "They can still submit inside the grace window; the register beside this note lists who."}
            </Note>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Submissions in"
          value={roster.submitted}
          foot={`${enrolled.length} active enrolment${enrolled.length === 1 ? "" : "s"} on this cohort`}
          tone="leaf"
          icon={Inbox}
        />
        <Stat
          label="Still to mark"
          value={ungraded}
          foot={
            ungraded === 0
              ? "Every submission carries a mark"
              : `${markedCount} of ${roster.submitted} returned so far`
          }
          tone={ungraded > 0 ? "clay" : "moss"}
          icon={CircleCheck}
          emphasis
        />
        <Stat
          label="Flagged late"
          value={lateCount}
          foot={
            lateCount === 0
              ? "Nobody used the two-day grace window"
              : "Late is recorded on the student's row, not hidden"
          }
          tone={lateCount > 0 ? "berry" : "water"}
          icon={Clock}
        />
        <Stat
          label="Average so far"
          value={average === null ? "—" : `${average}%`}
          foot={
            average === null
              ? "Nothing marked yet"
              : `${marked}/${markedCount * assignment.marks} awarded across ${markedCount} paper${markedCount === 1 ? "" : "s"}`
          }
          tone="gold"
          icon={Award}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <Card className="min-w-0 p-5">
          <CardHeader className="mb-4 flex-wrap gap-3">
            <CardTitle>Submissions</CardTitle>
            <div className="md:ml-auto flex flex-wrap items-center gap-2">
              <ViewToggle
                view={layout}
                hrefFor={(next) => href({ layout: next, page: null })}
                label="Submissions layout"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: "all", label: "Everyone" },
                { key: "ungraded", label: "To mark" },
                { key: "graded", label: "Marked" },
                { key: "late", label: "Late" },
              ].map((chip) => {
                const active = chip.key === state;
                return (
                  <Link
                    key={chip.key}
                    href={href({ state: active ? null : (chip.key as State), page: null })}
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

          <form className="mb-4 flex flex-wrap items-center gap-2" action={`/admin/assignments/${id}`} method="get">
            {state !== "all" ? <input type="hidden" name="state" value={state} /> : null}
            {layout === "cards" ? <input type="hidden" name="layout" value="cards" /> : null}
            <label className="sr-only" htmlFor="student">
              Search submissions by name, registration id or email
            </label>
            <input
              id="student"
              name="q"
              defaultValue={q}
              maxLength={80}
              placeholder="Name, reg id or email…"
              className="h-9 min-w-0 w-full max-w-[18rem] rounded-lg border border-border bg-surface px-3 text-[12.5px] text-heading focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              className="press inline-flex h-9 items-center rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast"
            >
              Search
            </button>
            {q ? (
              <Link
                href={href({ q: null, page: null })}
                className="press inline-flex h-9 items-center rounded-lg border border-border px-3 text-[12.5px] font-semibold text-heading transition-colors hover:border-accent"
              >
                Clear
              </Link>
            ) : null}
          </form>

          {roster.rows.length === 0 ? (
            <Empty
              icon={<FileText />}
              title="Nothing has been submitted yet"
              hint="As soon as a student sends an answer it appears here with their files, ready to mark. Marks save one at a time — there is no batch button to press by accident."
            />
          ) : rows.length === 0 ? (
            <Empty
              icon={<CircleX />}
              title="No submission matches this view"
              hint={
                q
                  ? "Nobody in this filter matches that search. Names are matched within this paper only."
                  : state === "late"
                    ? "Nobody submitted after the deadline for this assignment."
                    : "Everything in this filter has been dealt with."
              }
            />
          ) : layout === "cards" ? (
            <ul className="grid gap-2.5">
              {rows.map((row) => {
                const tone: Tone =
                  row.status === "graded"
                    ? "moss"
                    : row.status === "late"
                      ? "berry"
                      : "gold";
                return (
                  <li key={row.id}>
                    {/* The row is a cream surface so the embedded grade form's inputs keep the
                        page's own token colours; the tint drives only its border and chip. */}
                    <div style={toneStyle(tone)} className="rounded-2xl border-l-4 border-y border-r border-[color:var(--tint)] bg-surface p-3.5">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold ${toneSoft(tone)}`}
                          aria-hidden="true"
                        >
                          {initials(row.name || row.regId)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-semibold text-heading">
                            {row.name}
                          </span>
                          <span className="block truncate text-[11.5px] text-muted-foreground">
                            {row.regId || "no reg id"}
                            {row.email ? ` · ${row.email}` : ""}
                          </span>
                        </span>
                        <Badge
                          tone={
                            row.status === "graded"
                              ? "success"
                              : row.status === "late"
                                ? "danger"
                                : "warn"
                          }
                        >
                          {STATE_LABEL[row.status] ?? row.status}
                        </Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
                        <span>
                          {formatWat(row.submittedAt, { day: "numeric", month: "short" })} ·{" "}
                          {relativeTime(row.submittedAt)}
                        </span>
                        <span>{row.wordCount} words</span>
                        <span className="font-bold tabular-nums text-heading">
                          {row.mark === null ? "—" : `${row.mark}/${assignment.marks}`}
                        </span>
                      </div>
                      <div className="mt-2">
                        <GradingRow
                          submissionId={row.id}
                          studentLabel={row.name}
                          marks={assignment.marks}
                          initialMark={row.mark}
                          initialFeedback={row.feedback}
                          alreadyGraded={row.status === "graded"}
                        />
                      </div>

                      {row.feedback ? (
                        <p className="mt-2 break-words text-[11.5px] italic leading-relaxed text-muted-foreground">
                          Feedback already sent:{" "}
                          {row.feedback.length > 240 ? `${row.feedback.slice(0, 240).trimEnd()}…` : row.feedback}
                        </p>
                      ) : null}

                      {bodyById.get(row.id)?.trim() ? (
                        <details className="mt-2.5 border-t border-border-soft pt-2.5">
                          <summary className="press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading transition-colors hover:border-accent">
                            <FileText className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                            Read the answer ({row.wordCount} words)
                          </summary>
                          <p className="mt-2 max-h-[22rem] overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-surface-2 p-3 text-[12.5px] leading-relaxed text-fg">
                            {bodyById.get(row.id)}
                          </p>
                        </details>
                      ) : null}

                      {row.uploads.length > 0 ? (
                        <ul className="mt-2.5 space-y-1.5 border-t border-border-soft pt-2.5">
                          {row.uploads.map((file) => (
                            <li key={file.key} className="flex min-w-0 items-center gap-2.5">
                              <Paperclip
                                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                                strokeWidth={1.9}
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-heading">
                                {file.filename}
                              </span>
                              <span className="shrink-0 text-[10.5px] text-muted-foreground">
                                {file.sizeLabel}
                              </span>
                              <a
                                href={file.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`press inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold no-underline transition-colors ${
                                  file.href
                                    ? "border-border bg-surface text-heading hover:border-accent"
                                    : "pointer-events-none border-border bg-surface-2 text-muted-foreground"
                                }`}
                                aria-disabled={file.href ? undefined : true}
                              >
                                {file.href ? (
                                  <Download className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                                ) : (
                                  <Lock className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                                )}
                                {file.href ? "Open" : "Unavailable"}
                              </a>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <DataTable
              label="Submissions for this assignment"
              columns={[
                { label: "Student", className: "min-w-[13rem]" },
                { label: "Sent" },
                { label: "Mark" },
                { label: "Status" },
                { label: "Grade", className: "min-w-[11rem] text-right" },
              ]}
              rows={rows.map((row) => {
                const body = bodyById.get(row.id)?.trim();
                return {
                  cells: [
                    {
                      node: (
                        <span className="flex min-w-0 items-start gap-2.5">
                          <span
                            className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-neutral-soft text-[11px] font-bold text-heading"
                            aria-hidden="true"
                          >
                            {initials(row.name || row.regId)}
                          </span>
                          <span className="min-w-0">
                            <span className="block max-w-[14rem] truncate text-[13px] font-semibold text-heading">
                              {row.name}
                            </span>
                            <span className="block max-w-[16rem] truncate text-[11.5px] text-muted-foreground">
                              {row.regId || "no reg id"}
                              {row.email ? ` · ${row.email}` : ""}
                            </span>
                            {body || row.uploads.length > 0 ? (
                              <details className="mt-1">
                                <summary className="cursor-pointer text-[11px] font-semibold text-accent-strong">
                                  {body ? `Read answer (${row.wordCount} w)` : "Files"}
                                  {row.uploads.length > 0 ? ` · ${row.uploads.length} file${row.uploads.length === 1 ? "" : "s"}` : ""}
                                </summary>
                                {body ? (
                                  <p className="mt-1.5 max-h-[14rem] max-w-[26rem] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-surface-2 p-2.5 text-[11.5px] leading-relaxed text-fg">
                                    {body}
                                  </p>
                                ) : null}
                                {row.uploads.length > 0 ? (
                                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                                    {row.uploads.map((file) => (
                                      <a
                                        key={file.key}
                                        href={file.href ?? undefined}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={`inline-flex max-w-[14rem] items-center gap-1 truncate rounded-lg border px-2 py-1 text-[11px] font-semibold no-underline ${
                                          file.href
                                            ? "border-border bg-surface text-heading hover:border-accent"
                                            : "pointer-events-none border-border bg-surface-2 text-muted-foreground"
                                        }`}
                                        aria-disabled={file.href ? undefined : true}
                                      >
                                        <Paperclip className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                                        <span className="truncate">{file.filename}</span>
                                      </a>
                                    ))}
                                  </span>
                                ) : null}
                              </details>
                            ) : null}
                          </span>
                        </span>
                      ),
                    },
                    {
                      node: (
                        <span className="whitespace-nowrap text-[12px] text-heading">
                          {formatWat(row.submittedAt, { day: "numeric", month: "short" })}
                          <span className="block text-[11px] text-muted-foreground">
                            {relativeTime(row.submittedAt)} · {row.wordCount} words
                          </span>
                        </span>
                      ),
                    },
                    {
                      node: (
                        <span className="whitespace-nowrap text-[13px] font-bold tabular-nums text-heading">
                          {row.mark === null ? "—" : `${row.mark}/${assignment.marks}`}
                        </span>
                      ),
                    },
                    {
                      node: (
                        <Badge
                          tone={
                            row.status === "graded"
                              ? "success"
                              : row.status === "late"
                                ? "danger"
                                : "warn"
                          }
                        >
                          {STATE_LABEL[row.status] ?? row.status}
                        </Badge>
                      ),
                    },
                    {
                      className: "text-right",
                      node: (
                        <div className="flex justify-end">
                          <GradingRow
                            submissionId={row.id}
                            studentLabel={row.name}
                            marks={assignment.marks}
                            initialMark={row.mark}
                            initialFeedback={row.feedback}
                            alreadyGraded={row.status === "graded"}
                          />
                        </div>
                      ),
                    },
                  ],
                };
              })}
            />
          )}

          <Pager
            page={safePage}
            pages={pages}
            total={paged.total}
            noun={paged.total === 1 ? "submission" : "submissions"}
            hrefFor={(next) => href({ page: next })}
          />
        </Card>

        <aside className="min-w-0 space-y-5">
          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Missing submissions</CardTitle>
              <Badge tone={missing.length === 0 ? "success" : "danger"}>
                {missing.length === 0 ? "All in" : `${missing.length} missing`}
              </Badge>
            </CardHeader>
            {enrolled.length === 0 ? (
              <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                No active enrolments on this cohort, so there is nobody expected to submit. Attach
                students from the roster first.
              </p>
            ) : missing.length === 0 ? (
              <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                Every active student has sent something. Nothing is outstanding on the register.
              </p>
            ) : (
              <>
                <p className="mb-2 text-[12px] leading-relaxed text-muted-foreground">
                  {graceClosed
                    ? "The grace window has closed. These students have no coursework mark and will score zero on this paper unless you reopen it."
                    : "Still inside the grace window — these students can submit until the second day after the deadline."}
                </p>
                <ul className="max-h-[19rem] space-y-1.5 overflow-auto pr-1">
                  {missing.slice(0, 50).map((row) => (
                    <li key={row.userId} className="flex items-center gap-2.5">
                      <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.9} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-semibold text-heading">
                          {row.name}
                        </span>
                        <span className="block truncate text-[10.5px] text-muted-foreground">
                          {regByUser.get(row.userId) ?? "no reg id"} · {row.email}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                {missing.length > 50 ? (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Showing the first 50 of {missing.length}.
                  </p>
                ) : null}
              </>
            )}
          </Card>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Files students attached</CardTitle>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                <Lock className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                Private bucket
              </span>
            </CardHeader>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              {files} file{files === 1 ? "" : "s"} on the submissions listed here. Each Open
              link is signed for this render only and stops working after ten minutes, so a copied
              link cannot be forwarded to a class group. A file never appears beside another
              student&apos;s row; where signing failed the row shows Unavailable rather than a dead
              link. Reload this page for fresh links.
            </p>
          </Card>

          <Card className="p-5">
            <CardHeader className="mb-3">
              <CardTitle>Deadlines on record</CardTitle>
            </CardHeader>
            <dl className="space-y-2 text-[12.5px]">
              <Line label="Opened" value={formatWat(assignment.openAt, { day: "numeric", month: "long", year: "numeric" })} />
              <Line
                label="Deadline"
                value={`${formatWat(assignment.dueAt, { day: "numeric", month: "long" })} · ${formatWat(assignment.dueAt, { hour: "2-digit", minute: "2-digit" })} UTC+1`}
              />
              <Line label="Late accepted until" value={formatWat(new Date(assignment.dueAt.getTime() + LATE_GRACE_MS), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} />
              <Line label="Worth" value={`${assignment.marks} marks · coursework component`} />
            </dl>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href="/admin/assignments"
      className="press inline-flex h-9 items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-heading"
    >
      <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
      Marking queue
    </Link>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right font-semibold text-heading">{value}</dd>
    </div>
  );
}
