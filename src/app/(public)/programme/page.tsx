import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  Award,
  BadgeCheck,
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
import { AnimatedList } from "@/components/ui/animated-list";
import { BentoCard, BentoGrid } from "@/components/ui/bento-grid";
import { buttonVariants } from "@/components/ui/button";
import { Reveal } from "@/components/ui/motion";
import type { Tone } from "@/components/ui/tint";
import {
  assessmentLabel,
  currentCohort,
  listModules,
  programmeSetting,
  sessionDatesByModule,
} from "@/lib/services/programme";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Programme & curriculum",
  description:
    "Nine months, nine modules, one online class each month — the full PIGD School of Biodiversity curriculum and assessment structure.",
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

/**
 * The three phases, in the school's own words — the titles, month ranges and
 * sentences are the ones that were already on this page; only the layout and
 * the photographs are new.
 *
 * The pictures are frames from PIGD's field films and the licensed stills the
 * landing page already credits, chosen so each one shows what its phase is
 * actually about: regrowth for the science, the water for the practice, people
 * for the application. They are cut at 16/9 because that is the shape these
 * panoramic frames were shot in — `regrowth.jpg` is 1400×574 and
 * `climate-march.jpg` is 1400×786, so a 16/9 band throws away at most a
 * quarter of the width and nothing of the subject. A 4/3 box would have eaten
 * half of each composition, which is the distortion the owner rejected on the
 * landing page.
 */
const PHASES: {
  tag: string;
  title: string;
  body: string;
  photo: string;
  alt: string;
  tone: Tone;
}[] = [
  {
    tag: "Months 1–3",
    title: "Foundations",
    body: "Ecology, taxonomy and the genetic basis of conservation. The first assessment closes in month 3.",
    photo: "/media/regrowth.jpg",
    alt: "New growth along the muddy bank of a Niger Delta creek",
    tone: "leaf",
  },
  {
    tag: "Months 4–6",
    title: "Practice",
    body: "Field methods, wildlife monitoring and community conservation. The second assessment is in month 6.",
    photo: "/media/livelihood-net.jpg",
    alt: "A fisherman casting a net from a canoe at low sun",
    tone: "water",
  },
  {
    tag: "Months 7–9",
    title: "Application",
    body: "Policy, climate change and a capstone project, ending with the comprehensive final examination.",
    photo: "/media/climate-march.jpg",
    alt: "A community climate march, a frame from PIGD field footage",
    tone: "clay",
  },
];

/** The band behind the headline. A mangrove islet in the Rivers State
 *  waterways, from PIGD's own footage — the habitat the syllabus is built on,
 *  and the only thing on this page that is a photograph of somewhere we work
 *  rather than of a classroom that has not happened yet. */
const HERO_IMAGE = "/media/waterway-poster.jpg";
const HERO_ALT = "A mangrove islet in the Rivers State waterways";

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
  // The address has to come from the settings document, not the build-time
  // constant: an admin who changes it at /admin/settings would otherwise move
  // the footer and leave this notice — the one an applicant with no form reads
  // most carefully — quoting the old one.
  const [modules, dates, settings] = await Promise.all([
    listModules(),
    sessionDatesByModule(cohort?._id ?? null),
    programmeSetting(),
  ]);
  const assessmentCount = modules.filter((module) => module.isAssessment).length || 3;

  return (
    <>
      {/* ---------------------------------------------------------------- hero
          The photograph is the band and the words sit on a gradient laid over
          its left side, which is how every other public page here opens. The
          image is `priority` because it is the largest thing above the fold on
          this route; the scrim is a pseudo-element on the section, not a
          wrapper, so nothing about the copy's own layout changes. */}
      <section className="page-hero snap">
        <Image
          src={HERO_IMAGE}
          alt={HERO_ALT}
          fill
          priority
          sizes="100vw"
          className="page-hero-img"
        />
        <div className="wrap">
          {note === "no-cohort" && (
            <div className="notice notice-warn mb-6" role="status">
              <Info aria-hidden="true" />
              <span>
                <b className="block text-[14px]">Applications are not open right now.</b>
                No cohort is accepting admissions today, so there is no form to fill yet. Read the
                curriculum below, and write to{" "}
                <a href={`mailto:${settings.contactEmail}`} className="underline underline-offset-2">
                  {settings.contactEmail}
                </a>{" "}
                — we will tell you the moment the next window opens.
              </span>
            </div>
          )}
          <span className="eyebrow eyebrow-line rise inline-block">Programme &amp; curriculum</span>
          <div className="mt-3.5 flex flex-wrap items-end justify-between gap-7">
            <div className="rise max-w-[700px]" style={{ animationDelay: "0.07s" }}>
              <h1 className="display-2">Nine months of rigorous, field-grounded study.</h1>
              <p className="lead mt-3.5">
                One online class each month, {modules.length || 9} modules,{" "}
                {assessmentCount === 1 ? "one assessment" : `${assessmentCount} assessments`} and a
                capstone project. Built for working professionals and graduates across Africa.
              </p>
            </div>
            <div className="rise flex flex-wrap gap-2.5" style={{ animationDelay: "0.14s" }}>
              <Link href="/news" className={buttonVariants({ variant: "gold" })}>
                Latest news
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="#modules" className={buttonVariants({ variant: "outline" })}>
                View modules
              </a>
            </div>
          </div>

          {/* The four facts arrive one after another off the left edge, the way
              the stat row on the landing page does. `from="left"` rather than
              the default: a tile that scales from its own centre looks like it
              is inflating, and these sit in a row, not a list. */}
          <AnimatedList
            as="ul"
            from="left"
            delay={130}
            className="mt-8 grid grid-cols-2 gap-3.5 lg:grid-cols-4"
          >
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
            <Stat label="Online classes" icon={Video} value={String(modules.length || 9)} foot="One per month · Google Meet" />
            <Stat label="Assessments" icon={ClipboardCheck} value={String(assessmentCount)} foot="Months 3, 6 and 9" />
            <Stat label="Study load" icon={Clock} value="4–6 h" foot="Per week, part-time" />
          </AnimatedList>

          <p className="mt-5 text-[11.5px] text-[color:rgb(246_243_233/0.55)]">
            {HERO_ALT} — a frame from PIGD&rsquo;s field footage.
          </p>
        </div>
      </section>

      <section className="py-14">
        <div className="wrap">
          <Reveal>
            <span className="eyebrow eyebrow-line">The nine months</span>
            <h2 className="display-2 mt-3">Three phases.</h2>
          </Reveal>
          <BentoGrid className="mt-6 md:grid-cols-3">
            {PHASES.map((phase, index) => (
              <Reveal key={phase.title} delay={index * 0.09} className="h-full min-w-0">
                <BentoCard
                  tone={phase.tone}
                  eyebrow={phase.tag}
                  name={phase.title}
                  description={phase.body}
                  image={phase.photo}
                  imageAlt={phase.alt}
                  imageRatio="16 / 9"
                  imageSizes="(max-width: 767px) 92vw, 31vw"
                  className="h-full"
                />
              </Reveal>
            ))}
          </BentoGrid>

          {/* Provenance stated per frame, not as a blanket label. Two of these
              three are cut from PIGD&rsquo;s own field films and one is licensed
              stock, and a credit that says &ldquo;all stock&rdquo; over a Niger
              Delta creek is as false as one that says &ldquo;our fieldwork&rdquo;
              over a stock canoe. The honest ceiling is the habitats: the school
              has never run, so nothing here can document a class. */}
          <p className="media-credit">
            <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              The creek bank and the march are frames from PIGD&rsquo;s own field films; the
              fisherman is licensed stock (Pexels). The School of Biodiversity has never run, so
              there is no photograph of a class to show — these are the habitats the programme is
              built around.
            </span>
          </p>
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

          {/* The nine modules arrive one after another, top edge first, which is
              the direction this list reads. Every accordion is in the served HTML
              and stays visible if the scroll trigger ever misses — the same
              fail-open contract the landing page holds. */}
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
            <AnimatedList delay={70} className="gap-2.5">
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
            </AnimatedList>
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

/**
 * One fact on the photograph. The cream card these used to be is the right
 * surface on flat paper and the wrong one over a picture: four bright panels
 * read as a form laid on top of the hero rather than as part of it. So they
 * take the same glass as the chips in the landing hero — a translucent forest
 * panel, a hairline of cream, a blur — and the colour comes from the band, not
 * from the theme, because this section is dark whatever the cookie says.
 */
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
    <li className="hero-glass">
      <div className="hero-glass-label">
        {label}
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      </div>
      <div className="hero-glass-value">{value}</div>
      <div className="hero-glass-foot">{foot}</div>
    </li>
  );
}
