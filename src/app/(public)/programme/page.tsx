import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  Award,
  Binoculars,
  BookOpen,
  Bug,
  CalendarRange,
  ClipboardCheck,
  CloudSun,
  Clock,
  Dna,
  Info,
  Layers,
  Scale,
  Sprout,
  Trees,
  Users,
  Video,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DEFAULT_CONTACT_EMAIL } from "@/lib/site";
import { assessmentLabel, currentCohort, listModules, sessionDatesByModule } from "@/lib/services/programme";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Programme & curriculum",
  description:
    "Nine months, nine modules, one live class each month — the full PIGD School of Biodiversity curriculum and assessment structure.",
};

const ICONS = {
  sprout: Sprout,
  bug: Bug,
  dna: Dna,
  trees: Trees,
  binoculars: Binoculars,
  users: Users,
  scale: Scale,
  "cloud-sun": CloudSun,
  award: Award,
} as const;

const ASSESSMENTS = [
  { name: "First assessment", month: 3, weight: "20%", format: "Objective · online" },
  { name: "Second assessment", month: 6, weight: "25%", format: "Objective · online" },
  { name: "Final examination", month: 9, weight: "40%", format: "Comprehensive · online" },
  { name: "Assignments & attendance", month: "1–9", weight: "15%", format: "Continuous" },
];

export default async function ProgrammePage({
  searchParams,
}: {
  searchParams: Promise<{ note?: string }>;
}) {
  // /apply redirects here when there is nothing to apply to. Before this read the
  // query, the applicant pressed the button and the page looked unchanged — the
  // bounce felt like a broken link rather than an answer.
  const { note } = await searchParams;
  const cohort = await currentCohort();
  const [modules, dates] = await Promise.all([
    listModules(),
    sessionDatesByModule(cohort?._id ?? null),
  ]);
  const assessmentCount = modules.filter((module) => module.isAssessment).length || 3;

  return (
    <>
      <section className="hero pb-7">
        <div className="wrap">
          {note === "no-cohort" && (
            <div className="notice notice-warn mb-6" role="status">
              <Info aria-hidden="true" />
              <span>
                <b className="block text-[14px]">Applications are not open right now.</b>
                No cohort is accepting admissions today, so there is no form to fill yet. Read the
                curriculum below, and write to{" "}
                <a href={`mailto:${DEFAULT_CONTACT_EMAIL}`} className="underline underline-offset-2">
                  {DEFAULT_CONTACT_EMAIL}
                </a>{" "}
                — we will tell you the moment the next window opens.
              </span>
            </div>
          )}
          <span className="eyebrow eyebrow-line">Programme &amp; curriculum</span>
          <div className="mt-3.5 flex flex-wrap items-end justify-between gap-7">
            <div className="max-w-[700px]">
              <h1 className="display-2">Nine months of rigorous, field-grounded study.</h1>
              <p className="lead mt-3.5">
                One live class each month, {modules.length || 9} modules,{" "}
                {assessmentCount === 1 ? "one assessment" : `${assessmentCount} assessments`} and a
                capstone project. Built for working professionals and graduates across Africa.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link href="/news" className={buttonVariants({ variant: "gold" })}>
                Latest news
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="#modules" className={buttonVariants({ variant: "outline" })}>
                View modules
              </a>
            </div>
          </div>

          <div className="mt-8 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Duration"
              icon={CalendarRange}
              value="9 months"
              foot={
                cohort
                  ? `${formatWat(cohort.startsAt, { month: "short" })} – ${formatWat(cohort.endsAt, { month: "short", year: "numeric" })}`
                  : "One cohort per year"
              }
            />
            <Stat label="Live classes" icon={Video} value={String(modules.length || 9)} foot="One per month · Google Meet" />
            <Stat label="Assessments" icon={ClipboardCheck} value={String(assessmentCount)} foot="Months 3, 6 and 9" />
            <Stat label="Study load" icon={Clock} value="4–6 h" foot="Per week, part-time" />
          </div>
        </div>
      </section>

      <section className="py-14">
        <div className="wrap grid gap-4 md:grid-cols-3">
          {[
            {
              tag: "Months 1–3",
              tone: "border-accent/30 bg-accent-soft text-accent-strong",
              title: "Foundations",
              body: "Ecology, taxonomy and the genetic basis of conservation. The first assessment closes in month 3.",
            },
            {
              tag: "Months 4–6",
              tone: "border-[color:var(--success-text)]/25 bg-success-soft text-success",
              title: "Practice",
              body: "Field methods, wildlife monitoring and community conservation. The second assessment is in month 6.",
            },
            {
              tag: "Months 7–9",
              tone: "border-[color:var(--info-text)]/25 bg-info-soft text-info",
              title: "Application",
              body: "Policy, climate change and a capstone project, ending with the comprehensive final examination.",
            },
          ].map((phase) => (
            <div key={phase.title} className="rounded-3xl border border-border bg-surface p-6 shadow-panel">
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold ${phase.tone}`}>
                {phase.tag}
              </span>
              <h2 className="mt-3 font-display text-[1.18rem] text-heading">{phase.title}</h2>
              <p className="fine mt-1.5">{phase.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="pb-16 pt-2" id="modules">
        <div className="wrap">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-5">
            <div>
              <span className="eyebrow eyebrow-line">Curriculum</span>
              <h2 className="display-2 mt-3">The nine modules</h2>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-neutral-soft px-3.5 py-1.5 text-[12px] font-semibold text-neutral">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Scheme of work included
            </span>
          </div>

          {modules.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-surface p-10 text-center">
              <h3 className="font-display text-[1.15rem] text-heading">
                The curriculum is being finalised
              </h3>
              <p className="fine mx-auto mt-2 max-w-md">
                Module details are published once the school confirms the scheme of work for the next
                cohort.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {modules.map((module, index) => {
                const Icon = ICONS[module.icon as keyof typeof ICONS] ?? BookOpen;
                const startsAt = dates.get(module.position);
                const badge = module.isAssessment
                  ? module.position === 9
                    ? "border-[color:var(--danger-text)]/25 bg-danger-soft text-danger"
                    : "border-warning/25 bg-warning-soft text-warning"
                  : "border-border bg-neutral-soft text-neutral";
                return (
                  <details
                    key={module.position}
                    className="overflow-hidden rounded-2xl border border-border bg-surface shadow-panel"
                    open={index === 0}
                  >
                    <summary className="flex cursor-pointer list-none items-center gap-4 p-5 [&::-webkit-details-marker]:hidden">
                      <span className="w-8 shrink-0 font-display text-[26px] text-accent">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="module-ico">
                        <Icon aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-heading">
                          {module.title}
                        </span>
                        <span className="fine truncate">
                          {module.facilitator}
                          {startsAt
                            ? ` · Class ${formatWat(startsAt, { day: "numeric", month: "short", year: "numeric" })}`
                            : ""}
                        </span>
                      </span>
                      <span
                        className={`hidden shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold sm:inline-flex ${badge}`}
                      >
                        {module.isAssessment ? assessmentLabel(module.position) : "Materials"}
                      </span>
                    </summary>
                    <div className="border-t border-border-soft bg-surface-2 p-5">
                      <p className="text-[14px] text-foreground/90">{module.summary}</p>
                      <div className="mt-4 grid gap-6 sm:grid-cols-2">
                        {module.topics.length > 0 && (
                          <div>
                            <div className="eyebrow text-[10px]">Scheme of work</div>
                            <ul className="fine mt-2 list-disc space-y-1 pl-4 leading-[1.7]">
                              {module.topics.map((topic) => (
                                <li key={topic}>{topic}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {module.outcomes.length > 0 && (
                          <div>
                            <div className="eyebrow text-[10px]">Learning outcomes</div>
                            <ul className="fine mt-2 list-disc space-y-1 pl-4 leading-[1.7]">
                              {module.outcomes.map((outcome) => (
                                <li key={outcome}>{outcome}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className="section-tint py-14">
        <div className="wrap grid gap-9 lg:grid-cols-[1fr_1.1fr] lg:items-start">
          <div>
            <span className="eyebrow eyebrow-line">Assessment</span>
            <h2 className="display-2 mt-3">How you are assessed</h2>
            <p className="lead mt-3">
              Objective, online assessments in months 3 and 6, then a comprehensive final exam in
              month 9. Attendance and assignments also count toward graduation.
            </p>
            <div className="notice notice-info mt-4">
              <Info aria-hidden="true" />
              <span>
                Pass marks and certificate eligibility are published before the programme begins.
                Results appear in your student portal when released.
              </span>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-panel">
            <table className="w-full text-left text-[13.5px]">
              <caption className="sr-only">Assessment weights</caption>
              <thead className="bg-surface-2 text-[11px] tracking-[0.08em] text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Assessment
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Month
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Weight
                  </th>
                  <th scope="col" className="hidden px-4 py-3 font-semibold sm:table-cell">
                    Format
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ASSESSMENTS.map((row) => (
                  <tr key={row.name}>
                    <td className="px-4 py-3 font-semibold text-heading">{row.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.month}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-heading">{row.weight}</td>
                    <td className="hidden px-4 py-3 text-muted-foreground sm:table-cell">
                      {row.format}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}

function Stat({
  label,
  icon: Icon,
  value,
  foot,
}: {
  label: string;
  icon: typeof Video;
  value: string;
  foot: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-5 shadow-panel">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        {label}
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      </div>
      <div className="mt-1.5 font-display text-[1.5rem] text-heading">{value}</div>
      <div className="fine mt-0.5">{foot}</div>
    </div>
  );
}
