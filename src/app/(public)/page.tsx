import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  CalendarDays,
  Check,
  Compass,
  Mail,
  Video,
} from "lucide-react";
import { ProgrammeAssistant } from "@/components/ai/programme-assistant";
import { Art } from "@/components/illustration";
import { ApplicationCountdown } from "@/components/public/application-countdown";
import { NewsCard } from "@/components/public/news-card";
import { CountUp, Reveal } from "@/components/ui/motion";
import { buttonVariants } from "@/components/ui/button";
import { toneSoft, toneStyle, toneText, type Tone } from "@/components/ui/tint";
import { moduleArt } from "@/lib/module-art";
import { APPLY_HREF, APPLY_LABEL, DEFAULT_CONTACT_EMAIL } from "@/lib/site";
import { latestNews } from "@/lib/services/publications";
import { currentCohort, listModules, trackCells } from "@/lib/services/programme";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** The three promises a prospective applicant actually filters on. */
const HERO_FACTS = [
  { icon: CalendarDays, label: "Nine months, part-time", tone: "leaf" as Tone },
  { icon: Video, label: "One live class each month", tone: "water" as Tone },
  { icon: Check, label: "A certificate anyone can verify", tone: "gold" as Tone },
];

/**
 * Two photographs and one promise card. The gallery exists because a biodiversity
 * school is about the living world and a page of cream cards cannot say that. The
 * third cell is deliberately not a testimonial: there are no graduates yet, and a
 * quote from a student who does not exist is the kind of thing an accreditation
 * panel finds.
 */
const GALLERY = [
  {
    src: "/images/butterfly.jpg",
    alt: "A student researcher examining a colourful butterfly through a hand lens in the forest",
    kicker: "Species",
    title: "You learn to identify what you actually find",
    body: "Taxonomy, survey methods and hand-lens work — on real specimens, in habitats you can reach.",
    tone: "clay" as Tone,
    tilt: "-1.4deg",
  },
  {
    src: "/images/leaf.jpg",
    alt: "Rain drops clinging to the underside of a fern frond",
    kicker: "Habitats",
    title: "Canopy to soil, read as one living system",
    body: "Ecology, hydrology and monitoring, taught as the connected thing it is in the field.",
    tone: "leaf" as Tone,
    tilt: "1.1deg",
  },
];

const PROMISES = [
  {
    icon: Video,
    title: "A live class every month",
    body: "Taught by researchers who work the field, and recorded for revision.",
  },
  {
    icon: Compass,
    title: "Field work close to home",
    body: "Practicum assignments are built around habitats you can reach, not expeditions you have to fund.",
  },
  {
    icon: BadgeCheck,
    title: "A certificate that verifies",
    body: "Every one carries a serial an employer can check on our public page.",
  },
];

const PILLARS = [
  { title: "Field-ready skills", body: "Survey methods, monitoring and data you can use on day one.", tone: "leaf" as Tone },
  { title: "Conservation science", body: "Ecology, genetics and taxonomy grounded in African ecosystems.", tone: "clay" as Tone },
  { title: "People & policy", body: "Community-led conservation and the law that protects it.", tone: "water" as Tone },
  { title: "Career pathway", body: "A capstone, a portfolio and a network that outlasts the course.", tone: "gold" as Tone },
];

const STEPS = [
  { title: "Apply online", body: "Five short steps, about fifteen minutes. Your answers are saved as you type.", tone: "leaf" as Tone },
  { title: "Get reviewed", body: "A real panel reads every application and emails the decision with your reference.", tone: "gold" as Tone },
  { title: "Open your portal", body: "Set a password, meet your cohort and pick up your class links.", tone: "water" as Tone },
  { title: "Learn and graduate", body: "Monthly live classes, assignments, assessments, then a verifiable certificate.", tone: "clay" as Tone },
];

const ELIGIBILITY = [
  "A secondary school certificate (O’Level) or equivalent.",
  "A stable enough connection for one live class a month.",
  "A passport photograph and a valid email address.",
  "Nine months of commitment — one class, one module, every month.",
];

const FAQ = [
  {
    q: "Do I need a science degree to apply?",
    a: "No. A secondary school certificate is the minimum. The programme is built for motivated graduates and professionals from any discipline who want to work in biodiversity.",
  },
  {
    q: "How do the live classes work?",
    a: "One class each month over Google Meet with a subject expert, recorded for revision. The join link lives in your student portal.",
  },
  {
    q: "How much time will it take each week?",
    a: "Plan on 4–6 hours: the monthly live session, readings, assignments and preparation for assessments.",
  },
  {
    q: "Is there a certificate at the end?",
    a: "Yes — a PIGD certificate with a unique verification number that any employer can check on our public verification page.",
  },
];

export default async function LandingPage() {
  const [cohort, modules, news] = await Promise.all([currentCohort(), listModules(), latestNews(3)]);
  const applicationsClosed =
    !cohort || cohort.status === "completed" || (cohort.regCloseAt && cohort.regCloseAt < new Date());

  const featured = modules
    .filter((module) => !module.isAssessment)
    .slice(0, 3)
    .map((module) => ({ module, ...moduleArt(module.icon, module.position) }));

  return (
    <>
      {/* ------------------------------------------------------------------ hero
          A photograph with a forest scrim, not a centred block of text: the
          headline column sits over the darkest part of the gradient so the
          contrast holds whatever the picture is doing underneath. */}
      <section className="hero-photo">
        <Image
          src="/images/hero.jpg"
          alt="A young field researcher pausing on a rainforest trail, notebook in hand, looking up at the canopy"
          fill
          priority
          sizes="100vw"
          className="hero-img kenburns"
        />
        <div className="wrap">
          <div className="max-w-[44rem]">
            <span className="rise eyebrow" style={{ color: "var(--gold-400)" }}>
              PIGD · School of Biodiversity
            </span>
            <h1
              className="rise display-hero mt-4 text-[#f8f5ec]"
              style={{ animationDelay: "0.07s" }}
            >
              Learn to protect the living world.
            </h1>
            <p
              className="rise mt-5 max-w-[46ch] text-[1.06rem] leading-[1.7] text-[#e6ece4]"
              style={{ animationDelay: "0.14s" }}
            >
              A nine-month, live-online school in biodiversity science and conservation
              practice — taught by the people who work the field.
            </p>

            <div
              className="rise mt-7 flex flex-wrap items-center gap-3"
              style={{ animationDelay: "0.21s" }}
            >
              <Link href={APPLY_HREF} className={buttonVariants({ variant: "gold", size: "lg" })}>
                {APPLY_LABEL}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/programme"
                className="press inline-flex h-12 items-center gap-2 rounded-xl border border-[#f8f5ec]/35 px-5 text-[14px] font-semibold text-[#f8f5ec] backdrop-blur transition-colors hover:border-[#f8f5ec]/70 hover:bg-[#f8f5ec]/10"
              >
                Explore the programme
              </Link>
            </div>

            <ul
              className="rise mt-8 flex flex-wrap items-center gap-x-6 gap-y-3"
              style={{ animationDelay: "0.28s" }}
            >
              {HERO_FACTS.map(({ icon: Icon, label, tone }) => (
                <li key={label} className="flex items-center gap-2.5 text-[13.5px] text-[#e6ece4]">
                  <span
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f8f5ec]/12 ring-1 ring-inset ring-[#f8f5ec]/20"
                    style={toneStyle(tone)}
                    aria-hidden="true"
                  >
                    <Icon className="h-4 w-4 text-[color:var(--tint)]" strokeWidth={2.1} />
                  </span>
                  {label}
                </li>
              ))}
            </ul>

            {cohort?.regCloseAt && !applicationsClosed ? (
              <div
                className="rise mt-8 inline-flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-[#f8f5ec]/25 bg-black/30 px-4 py-3 backdrop-blur"
                style={{ animationDelay: "0.35s" }}
              >
                <span className="text-[12.5px] font-semibold text-[#f8f5ec]">
                  {cohort.name} closes in
                </span>
                <ApplicationCountdown closesAt={cohort.regCloseAt} className="text-[#f8f5ec]" />
              </div>
            ) : (
              <p className="rise mt-8 text-[13px] text-[#cdd9d0]" style={{ animationDelay: "0.35s" }}>
                {cohort
                  ? `Registration for ${cohort.name} is not open yet — the next window is announced here and by email.`
                  : "Cohort C2027 dates are being confirmed. Write to us and we will tell you the moment applications open."}
              </p>
            )}
          </div>
        </div>
      </section>
      <div className="brand-ribbon" aria-hidden="true" />

      {/* ---------------------------------------------------------- stat strip */}
      <section className="wrap">
        <div className="stat-strip">
          {[
            { value: 9, suffix: " months", label: "Part-time, live online", tone: "leaf" as Tone },
            { value: modules.length || 9, suffix: " modules", label: "One per month", tone: "gold" as Tone },
            { value: 1, suffix: " class / month", label: "Led by field experts", tone: "water" as Tone },
            { value: 3, suffix: " assessments", label: "Months 3, 6 and 9", tone: "clay" as Tone },
          ].map((item, index) => (
            <Reveal key={item.label} delay={index * 0.06} className="h-full">
              <div className="flex items-start gap-3">
                <span
                  className={`mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${toneSoft(item.tone)}`}
                  aria-hidden="true"
                >
                  <span className="h-2 w-2 rounded-full bg-current" />
                </span>
                <div className="min-w-0">
                  <b className={toneText(item.tone)}>
                    <CountUp value={item.value} suffix={item.suffix} />
                  </b>
                  <span>{item.label}</span>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* -------------------------------------------------------------- gallery */}
      <section className="section pt-2">
        <div className="wrap">
          <Reveal>
            <div className="mb-7 flex flex-wrap items-end justify-between gap-5">
              <div className="max-w-[52ch]">
                <span className="eyebrow eyebrow-line">What it looks like</span>
                <h2 className="display-2 mt-3.5">Fieldwork, not slides.</h2>
              </div>
              <Link href="/news" className={buttonVariants({ variant: "ghost" })}>
                See the school in pictures
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </Reveal>

          <div className="postcards">
            {GALLERY.map((shot, index) => (
              <Reveal key={shot.src} delay={index * 0.08} className="h-full">
                <Link
                  href="/programme"
                  className="postcard h-full"
                  style={{ ["--tilt" as string]: shot.tilt }}
                >
                  <span className="postcard-media relative block">
                    <Image src={shot.src} alt={shot.alt} fill sizes="(min-width: 640px) 33vw, 100vw" />
                  </span>
                  <span className="postcard-body block">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.14em] ${toneSoft(shot.tone)}`}
                    >
                      {shot.kicker}
                    </span>
                    <span className="mt-2.5 block font-display text-[1.02rem] font-bold leading-snug text-heading">
                      {shot.title}
                    </span>
                    <span className="fine mt-1.5 block">{shot.body}</span>
                  </span>
                </Link>
              </Reveal>
            ))}

            <Reveal delay={0.16} className="h-full">
              <div className="tint-card flex h-full flex-col p-6" style={toneStyle("water")}>
                <h3 className="font-display text-[1.12rem] font-bold">Three things we promise</h3>
                <ul className="mt-4 space-y-3.5">
                  {PROMISES.map((promise) => (
                    <li key={promise.title} className="flex items-start gap-3">
                      <span className="tint-chip mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" aria-hidden="true">
                        <promise.icon className="h-3.5 w-3.5" strokeWidth={2.4} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-bold">{promise.title}</span>
                        <span className="tint-muted block text-[12.5px] leading-snug">
                          {promise.body}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/programme"
                  className="tint-solid press mt-auto inline-flex h-10 items-center justify-center gap-2 self-start rounded-xl px-4 text-[13px] font-bold no-underline"
                >
                  What the nine months cover
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- about */}
      <section className="section section-tint" id="about">
        <div className="wrap grid gap-10 lg:grid-cols-[1.02fr_.98fr] lg:items-center">
          <Reveal>
            <span className="eyebrow eyebrow-line">About the school</span>
            <h2 className="display-2 mt-3.5">
              A school for the people who will keep Africa&rsquo;s ecosystems alive.
            </h2>
            <p className="lead mt-4">
              Rigorous science, real field craft, and the policy and community literacy that makes
              either of them stick. You learn from active researchers and leave able to lead work
              wherever you serve.
            </p>
            <div className="mt-6 grid gap-3.5 sm:grid-cols-2">
              {PILLARS.map(({ title, body, tone }) => (
                <div key={title} className="lift rounded-2xl border border-border bg-surface p-5 shadow-panel">
                  <span
                    className={`inline-block h-3 w-3 rounded-full bg-current ${toneText(tone)}`}
                    aria-hidden="true"
                  />
                  <div className="mt-3 text-[14.5px] font-bold text-heading">{title}</div>
                  <p className="fine mt-1">{body}</p>
                </div>
              ))}
            </div>
          </Reveal>

          <Reveal delay={0.1}>
            <div className="relative">
              <div className="photo-frame aspect-[4/3.4] w-full">
                <Image
                  src="/images/field.jpg"
                  alt="A facilitator briefing a small group of students on a savanna field class"
                  fill
                  sizes="(min-width: 1024px) 46vw, 100vw"
                />
              </div>
              <div className="absolute -bottom-6 -left-2 max-w-[19rem] rounded-2xl border border-border bg-surface p-4 shadow-panel sm:-left-6">
                <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-accent-strong">
                  Field practicum
                </div>
                <p className="mt-1.5 text-[13.5px] leading-snug text-heading">
                  Every monthly class is paired with guided field work you can complete close to
                  home.
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------------------ curriculum */}
      <section className="section" id="curriculum">
        <div className="wrap">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-[56ch]">
              <span className="eyebrow eyebrow-line">The programme</span>
              <h2 className="display-2 mt-3.5">Nine months. Nine modules. One class a month.</h2>
            </div>
            <Link href="/programme" className={buttonVariants({ variant: "outline" })}>
              Full curriculum
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {modules.length > 0 ? (
            <>
              <div className="month-track">
                {trackCells(modules).map((cell) => (
                  <div
                    key={cell.label}
                    className={cell.isAssessment ? "month-cell month-cell-assessment" : "month-cell"}
                  >
                    <b>{cell.label}</b>
                    <span>{cell.short}</span>
                  </div>
                ))}
              </div>
              <div className="mt-6 grid gap-4 md:grid-cols-3">
                {featured.map(({ module, art, tone }, i) => (
                  <Link
                    key={module.title}
                    href="/programme"
                    style={{ ...toneStyle(tone), ["--art-accent" as string]: `var(--c-${tone})` }}
                    className="lift rounded-[20px] border border-border bg-surface p-5 no-underline shadow-panel"
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="text-[13.5px] font-bold leading-snug text-heading">
                        <span className="block text-[10.5px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                          Month {String(module.position).padStart(2, "0")}
                        </span>
                        {module.title}
                      </span>
                      <span
                        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${toneSoft(tone)}`}
                        aria-hidden="true"
                      >
                        <ArrowUpRight className="h-4 w-4" strokeWidth={2.2} />
                      </span>
                    </span>
                    <p className="fine clamp-2 mt-2">{module.summary}</p>
                    <span className="mt-3 block h-[88px] w-full text-[color:var(--tint)]" aria-hidden="true">
                      <Art art={art} />
                    </span>
                    <span className="fine mt-2 block truncate">{module.facilitator}</span>
                  </Link>
                ))}
              </div>
            </>
          ) : (
            /* The month strip used to render invented module names while the cards
               below it said the curriculum was unfinished — two answers to the same
               question. With nothing published, the honest state is one sentence. */
            <div className="rounded-[24px] border border-border bg-surface p-6 shadow-panel sm:p-8">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${toneSoft("moss")}`}
                  aria-hidden="true"
                >
                  <span className="h-6 w-6">
                    <Art art="books" />
                  </span>
                </span>
                <h3 className="font-display text-[1.15rem] font-bold text-heading">
                  The curriculum for the next cohort is being finalised
                </h3>
              </div>
              <p className="lead mt-3">
                Nine modules, one live class each month and assessments in months 3, 6 and 9 — the
                schemes of work appear here and on the programme page as soon as they are confirmed.
              </p>
              <Link href="/programme" className={`${buttonVariants({ variant: "outline" })} mt-5`}>
                Read the programme structure
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* ------------------------------------------------------------- admissions */}
      <section className="section section-tint">
        <div className="wrap grid gap-8 lg:grid-cols-[1.05fr_.95fr] lg:items-start">
          <Reveal>
            <span className="eyebrow eyebrow-line">How it works</span>
            <h2 className="display-2 mt-3.5">From application to graduation.</h2>
            <ol className="mt-6 space-y-3">
              {STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="lift flex items-start gap-4 rounded-2xl border border-border bg-surface p-4 shadow-panel"
                  style={toneStyle(step.tone)}
                >
                  <span
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-[15px] font-bold text-[color:var(--tint)]"
                    style={{ background: "color-mix(in srgb, var(--tint) 15%, transparent)" }}
                    aria-hidden="true"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display text-[1.02rem] font-bold text-heading">{step.title}</h3>
                    <p className="fine mt-1">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Reveal>

          <Reveal delay={0.08}>
            <div className="rounded-3xl border border-border bg-surface p-6 shadow-panel lg:p-8">
              <h3 className="font-display text-[1.15rem] font-bold text-heading">Who can apply</h3>
              <p className="lead mt-2 text-[15px]">
                Curiosity, commitment and a connection to the living world — not just a certificate.
              </p>
              <ul className="mt-5 space-y-3">
                {ELIGIBILITY.map((item) => (
                  <li key={item} className="check-item">
                    <span className="check-tick">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        aria-hidden="true"
                      >
                        <path d="M20 6 9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link href={APPLY_HREF} className={buttonVariants({ variant: "primary" })}>
                  {APPLY_LABEL}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <span className="fine">Decisions within 10 working days.</span>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ----------------------------------------------------------------- news */}
      {news.length > 0 && (
        <section className="section">
          <div className="wrap">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-6">
              <div>
                <span className="eyebrow eyebrow-line">News &amp; publications</span>
                <h2 className="display-2 mt-3.5">From the school</h2>
              </div>
              <Link href="/news" className={buttonVariants({ variant: "ghost" })}>
                All stories
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {news.map((item) => (
                <NewsCard key={item.slug} publication={item} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------------ faq */}
      <section className="section section-tint" id="faq">
        <div className="wrap grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:items-start">
          <div>
            <span className="eyebrow eyebrow-line">Questions</span>
            <h2 className="display-2 mt-3.5">Before you apply</h2>
            <p className="lead mt-3">
              Still unsure? Write to us — a real person replies. Or ask the assistant; it only knows
              what this page does.
            </p>
            <a
              href={`mailto:${DEFAULT_CONTACT_EMAIL}`}
              className="press mt-5 flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 no-underline shadow-panel transition-colors hover:border-accent"
            >
              <span
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${toneSoft("clay")}`}
                aria-hidden="true"
              >
                <Mail className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13.5px] font-bold text-heading">Admissions office</span>
                <span className="fine block truncate text-[color:var(--success-text)]">
                  {DEFAULT_CONTACT_EMAIL}
                </span>
              </span>
            </a>
            {cohort?.regCloseAt && !applicationsClosed && (
              <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-border bg-surface px-4 py-3 text-[12.5px] text-muted-foreground">
                <CalendarDays
                  className="h-4 w-4 shrink-0 text-chroma-water"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span>
                  Applications close{" "}
                  <b className="text-heading">
                    {formatWat(cohort.regCloseAt, { day: "numeric", month: "long", year: "numeric" })}
                  </b>
                </span>
              </div>
            )}
            <div className="mt-4">
              <ProgrammeAssistant />
            </div>
          </div>
          <div className="space-y-2.5">
            {FAQ.map((item) => (
              <details key={item.q} className="faq">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
