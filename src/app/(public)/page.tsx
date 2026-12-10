import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Check,
  Mail,
} from "lucide-react";
import { ProgrammeAssistant } from "@/components/ai/programme-assistant";
import { Art } from "@/components/illustration";
import { ApplicationCountdown } from "@/components/public/application-countdown";
import { NewsCard } from "@/components/public/news-card";
import { AnimatedList } from "@/components/ui/animated-list";
import { BentoCard, BentoGrid } from "@/components/ui/bento-grid";
import { CountUp, Reveal } from "@/components/ui/motion";
import { buttonVariants } from "@/components/ui/button";
import { toneSoft, toneStyle, toneText, type Tone } from "@/components/ui/tint";
import { moduleArt } from "@/lib/module-art";
import { APPLY_HREF, APPLY_LABEL } from "@/lib/site";
import { latestNews } from "@/lib/services/publications";
import { currentCohort, listModules, programmeSetting, trackCells } from "@/lib/services/programme";
import { cn, formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * The three promises, as the cards that float over the hero picture: a thumb,
 * a line to hold us to, and one sentence under it. Every word here is already
 * on this page — the labels are the programme's own facts and the sentences are
 * the eligibility line and two of the mission cards — because the brief was to
 * change the layout, not to invent claims.
 */
const HERO_FACTS = [
  {
    photo: "/media/portrait-notebook.jpg",
    alt: "An open field notebook and pen beside a jarred specimen on a wooden table",
    title: "Nine months, part-time",
    body: "One class, one module, every month.",
  },
  {
    photo: "/media/portrait-classroom.jpg",
    alt: "Students working on laptops in a library, one leaning over to help another",
    title: "One online class each month",
    body: "Taught by researchers who work the field, and recorded for revision.",
  },
  {
    photo: "/media/science-lab.jpg",
    alt: "A researcher in gloves and protective clothing at a microscope",
    title: "A certificate anyone can verify",
    body: "Every one carries a serial an employer can check on our public page.",
  },
];

/**
 * The four faces beside the hero's closing line. They are crops of one stock
 * photograph of five women in aso-oke, which is why they are four different
 * people rather than four crops of the same person — and why the line under
 * them claims nine years of field work, not a student body that does not exist
 * yet. The credit line in the fieldwork section covers them too.
 */
const AVATARS = [
  "/media/avatar-1.jpg",
  "/media/avatar-2.jpg",
  "/media/avatar-3.jpg",
  "/media/avatar-4.jpg",
];

/**
 * The mission cards. These are the three things an applicant can hold us to,
 * so they get the photographs and the largest type on the page after the hero.
 *
 * Every picture here is stock, licensed for free use, and every `alt` says what
 * is actually in the frame rather than what the sentence next to it is arguing.
 * That matters more than usual on this page: the School of Biodiversity has
 * never run, so there is no photograph of it to take, and a picture of a
 * mangrove creek is an illustration of a place we work, not evidence of a
 * classroom we have. The credit line under the section says so.
 *
 * The `portrait-*` files are crops of the stock frames, not the stock frames,
 * and they are cut at 4:5 because that is the ratio the card’s photo band uses.
 * The two numbers agreeing is the whole point: the browser crops nothing, and
 * `object-cover` means it stretches nothing either. Letting a 1.5 landscape
 * frame be pulled into a 0.8 box is what threw away half of every composition
 * and what the owner read — correctly — as distortion.
 */
const PROMISES = [
  {
    photo: "/media/portrait-classroom.jpg",
    alt: "Students working on laptops in a library, one leaning over to help another",
    title: "An online class every month",
    body: "Taught by researchers who work the field, and recorded for revision.",
    tone: "water" as Tone,
  },
  {
    photo: "/media/portrait-kingfisher.jpg",
    alt: "A kingfisher perched on a reed above still water",
    title: "Field work close to home",
    body: "Practicum assignments are built around habitats you can reach, not expeditions you have to fund.",
    tone: "leaf" as Tone,
  },
  {
    photo: "/media/portrait-notebook.jpg",
    alt: "An open field notebook and pen beside a jarred specimen on a wooden table",
    title: "A certificate that verifies",
    body: "Every one carries a serial an employer can check on our public page.",
    tone: "gold" as Tone,
  },
];

/**
 * What the work is, in three frames. The photographs were chosen for the
 * habitat and the people rather than for the colour: a creek bank, a man
 * earning his living on the water, a community with its own authority on it.
 * The chief is a crop too — the stock file is a portrait and the card is not.
 */
const STACK = [
  {
    photo: "/media/field-creek.jpg",
    alt: "Mangrove roots arching over a calm creek bank",
    kicker: "The field",
    title: "This is the classroom",
    body: "Creeks, mangrove banks and secondary growth — the habitats PIGD has worked in Rivers State since 2014. Your survey sites are chosen near where you already live.",
    /* The shape belongs with the picture, not the component, because what a
       frame can survive depends on what is in it. A square is also the only
       box that makes the narrow card as tall as the wide one next to it: the
       row is 617px, and at 4:3 this card would have ended 126px short, with
       the gap falling between the sentence and the button. */
    ratio: "1 / 1",
    tone: "leaf" as Tone,
  },
  {
    photo: "/media/livelihood-net.jpg",
    alt: "A fisherman casting a net from a canoe at low sun",
    kicker: "Livelihoods",
    title: "Conservation that includes the people on the water",
    body: "Biodiversity here is not wilderness with nobody in it. Fisheries, farming and flood are the same story, and the programme teaches both halves of it.",
    /* Across two thirds of the page a 4:3 band would be taller than the
       viewport, so this one is a wide letterbox — which costs 16% of the
       height and nothing that matters, because the frame is an establishing
       shot with open water above and below the boat. */
    ratio: "16 / 9",
    tone: "water" as Tone,
  },
  {
    photo: "/media/landscape-chief.jpg",
    alt: "A community leader in ceremonial dress walking with people beside him",
    kicker: "Where we work",
    title: "Community first, from Port Harcourt outward",
    body: "Every module ends in something a community can use — a baseline, a map, a plan. That is how the school stays useful and not merely academic.",
    /* Full width, so the picture sits beside the copy rather than above it, and
       takes 46% of the card: the paragraph is capped at a readable measure, and
       at the default 40% the text column was twice as wide as its own lines. */
    ratio: "4 / 3",
    tone: "clay" as Tone,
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
  { title: "Learn and graduate", body: "Monthly online classes, assignments, assessments, then a verifiable certificate.", tone: "clay" as Tone },
];

const ELIGIBILITY = [
  "A secondary school certificate (O’Level) or equivalent.",
  "A stable enough connection for one online class a month.",
  "A passport photograph and a valid email address.",
  "Nine months of commitment — one class, one module, every month.",
];

const FAQ = [
  {
    q: "Do I need a science degree to apply?",
    a: "No. A secondary school certificate is the minimum. The programme is built for motivated graduates and professionals from any discipline who want to work in biodiversity.",
  },
  {
    q: "How do the online classes work?",
    a: "One class each month over Google Meet with a subject expert, recorded for revision. The join link lives in your student portal.",
  },
  {
    q: "How much time will it take each week?",
    a: "Plan on 4–6 hours: the monthly online session, readings, assignments and preparation for assessments.",
  },
  {
    q: "Is there a certificate at the end?",
    a: "Yes — a PIGD certificate with a unique verification number that any employer can check on our public verification page.",
  },
];

/** Two cards across, the third spanning both. The hint follows the deck rather
 *  than the viewport because the deck lives in the right-hand column of the
 *  section from 1024px up, where a card is barely a fifth of the screen; without
 *  it Next guesses `100vw` and ships a file several times the size of the box. */
const PILLAR_SIZES = "(max-width: 767px) 92vw, (max-width: 1023px) 46vw, (max-width: 1279px) 28vw, 22vw";

export default async function LandingPage() {
  const [cohort, modules, news, settings] = await Promise.all([
    currentCohort(),
    listModules(),
    latestNews(3),
    programmeSetting(),
  ]);
  const applicationsOpen =
    !!cohort && cohort.status !== "completed" && (!cohort.regCloseAt || cohort.regCloseAt >= new Date());

  const featured = modules
    .filter((module) => !module.isAssessment)
    .slice(0, 3)
    .map((module) => ({ module, ...moduleArt(module.icon, module.position) }));

  return (
    <>
      {/* ------------------------------------------------------------------ hero
          The loop runs edge to edge and the words sit on a gradient laid over
          its left side, so the copy has contrast without the picture being
          boxed into a card. The scrim is a pseudo-element rather than a wrapper
          div, and `--landing-still` is what a reduced-motion reader gets in
          place of the video. This is stock rainforest, not PIGD's own footage. */}
      <section
        className="landing-hero snap"
        style={{ ["--landing-still" as string]: "url(/media/forest-poster.jpg)" }}
      >
        <video
          className="landing-video"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/media/forest-poster.jpg"
          aria-hidden="true"
        >
          <source src="/media/forest-loop.mp4" type="video/mp4" />
        </video>
        <div className="landing-grid">
          <div className="landing-copy">
            <span className="rise inline-flex items-center gap-2 rounded-full border border-[color:rgb(246_243_233/0.22)] bg-[color:rgb(6_26_20/0.42)] px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[color:var(--cream)] backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--c-leaf)]" aria-hidden="true" />
              PIGD · School of Biodiversity
            </span>
            <h1 className="rise display-hero mt-5" style={{ animationDelay: "0.07s" }}>
              Learn to protect the living world.
            </h1>
            <p className="lead rise mt-4 max-w-[46ch]" style={{ animationDelay: "0.14s" }}>
              A nine-month, live-online school in biodiversity science and conservation practice —
              taught by the people who work the field.
            </p>

            <div
              className="rise mt-7 flex flex-wrap items-center gap-3"
              style={{ animationDelay: "0.21s" }}
            >
              <Link href={APPLY_HREF} className={buttonVariants({ variant: "gold", size: "lg" })}>
                {APPLY_LABEL}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/programme" className={buttonVariants({ variant: "outline", size: "lg" })}>
                Explore the programme
              </Link>
            </div>

            <div className="landing-proof rise" style={{ animationDelay: "0.28s" }}>
              <div className="landing-avatars">
                {AVATARS.map((src) => (
                  <span key={src}>
                    <Image src={src} alt="" fill sizes="34px" />
                  </span>
                ))}
              </div>
              <p>Built on PIGD&rsquo;s field work in Nigeria and Africa.</p>
            </div>

            {cohort?.regCloseAt && applicationsOpen ? (
              <div
                className="rise mt-7 inline-flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-[color:rgb(246_243_233/0.22)] bg-[color:rgb(6_26_20/0.42)] px-4 py-3 backdrop-blur-md"
                style={{ animationDelay: "0.35s" }}
              >
                <span className="text-[12.5px] font-bold text-[color:var(--cream)]">
                  {cohort.name} closes in
                </span>
                <ApplicationCountdown closesAt={cohort.regCloseAt} />
              </div>
            ) : (
              <p
                className="rise mt-7 max-w-[48ch] text-[13px] text-[color:rgb(246_243_233/0.78)]"
                style={{ animationDelay: "0.28s" }}
              >
                {cohort
                  ? `Registration for ${cohort.name} is not open yet — the next window is announced here and by email.`
                  : "Cohort C2027 dates are being confirmed. Write to us and we will tell you the moment applications open."}
              </p>
            )}
          </div>

          <ul className="landing-facts" style={{ ["--facts-n" as string]: HERO_FACTS.length }}>
            {HERO_FACTS.map((fact, index) => (
              <li
                key={fact.title}
                className="landing-fact rise"
                style={{
                  ["--facts-i" as string]: index,
                  animationDelay: `${0.34 + index * 0.07}s`,
                }}
              >
                <div className="landing-fact-thumb">
                  <Image src={fact.photo} alt={fact.alt} fill sizes="54px" className="object-cover" />
                </div>
                <div className="landing-fact-copy">
                  <b>{fact.title}</b>
                  <span>{fact.body}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <div className="brand-ribbon" aria-hidden="true" />

      {/* ---------------------------------------------------------- stat cards */}
      <section className="wrap snap py-10 lg:py-12">
        <AnimatedList
          as="ul"
          from="left"
          delay={150}
          className="grid grid-cols-2 gap-3.5 md:grid-cols-4 md:gap-4"
        >
          {[
            { value: 9, suffix: " months", label: "Part-time, live online", tone: "leaf" as Tone },
            { value: modules.length || 9, suffix: " modules", label: "One per month", tone: "gold" as Tone },
            { value: 1, suffix: " class / month", label: "Led by field experts", tone: "water" as Tone },
            { value: 3, suffix: " assessments", label: "Months 3, 6 and 9", tone: "clay" as Tone },
          ].map((item) => (
            <li key={item.label} className="stat-card min-w-0" style={toneStyle(item.tone)}>
              <span className="stat-card-mark" aria-hidden="true" />
              <div className="min-w-0">
                <b className={toneText(item.tone)}>
                  <CountUp value={item.value} suffix={item.suffix} />
                </b>
                <span>{item.label}</span>
              </div>
            </li>
          ))}
        </AnimatedList>
      </section>

      {/* ------------------------------------------------------------- mission
          The text on the left, the three promises as a bento deck on the right:
          two cards side by side and the third spanning both. The spanning card
          puts its photograph beside the words instead of above them, because a
          band that is 4:5 across a full-width card is taller than a phone. */}
      <section className="section section-tint snap" id="about">
        <div className="wrap grid gap-10 lg:grid-cols-[minmax(0,.82fr)_minmax(0,1.18fr)] lg:items-start">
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
            <AnimatedList
              as="ul"
              delay={170}
              className="mt-6 grid gap-3 sm:grid-cols-2"
            >
              {PILLARS.map(({ title, body, tone }) => (
                <li
                  key={title}
                  className="lift min-w-0 rounded-2xl border border-border bg-surface p-4 shadow-panel"
                >
                  <span
                    className={`inline-block h-2.5 w-2.5 rounded-full bg-current ${toneText(tone)}`}
                    aria-hidden="true"
                  />
                  <div className="mt-2.5 text-[14px] font-bold text-heading">{title}</div>
                  <p className="fine mt-1">{body}</p>
                </li>
              ))}
            </AnimatedList>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link href={APPLY_HREF} className={buttonVariants({ variant: "primary" })}>
                {APPLY_LABEL}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/programme" className={buttonVariants({ variant: "ghost" })}>
                See the curriculum
              </Link>
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <BentoGrid className="md:grid-cols-2">
              {PROMISES.map(({ photo, alt, title, body, tone }, index) => (
                <BentoCard
                  key={title}
                  tone={tone}
                  image={photo}
                  imageAlt={alt}
                  imageSizes={PILLAR_SIZES}
                  imageRatio="4 / 5"
                  imageSide={index === PROMISES.length - 1}
                  className={index === PROMISES.length - 1 ? "md:col-span-2" : undefined}
                  name={title}
                  description={body}
                />
              ))}
            </BentoGrid>
          </Reveal>
        </div>
      </section>

      {/* --------------------------------------------------------- where we work
          Three frames of the habitat and the people, in the same card shape the
          curriculum uses below, so the page has a visual grammar rather than a
          different idea of a card every screen. */}
      <section className="section snap" id="field">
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

          <BentoGrid className="md:grid-cols-3">
            {STACK.map((panel, index) => (
              <Reveal
                key={panel.kicker}
                delay={index * 0.09}
                className={cn(
                  "h-full min-w-0",
                  index === 1 ? "md:col-span-2" : index === 2 ? "md:col-span-3" : null,
                )}
              >
                <BentoCard
                  tone={panel.tone}
                  image={panel.photo}
                  imageAlt={panel.alt}
                  eyebrow={panel.kicker}
                  name={panel.title}
                  description={panel.body}
                  href="/programme"
                  cta="Where this fits"
                  imageRatio={panel.ratio}
                  imageSide={index === 2}
                  imageSideWidth="md:w-[46%]"
                  className="h-full"
                />
              </Reveal>
            ))}
          </BentoGrid>

          <p className="media-credit">
            <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Photographs and aerial footage are licensed stock (Pexels), not documentation. The
              School of Biodiversity has never run, so there is no photograph of it yet to show —
              these are the habitats, the work and the classrooms the programme is built around.
            </span>
          </p>
        </div>
      </section>

      {/* ----------------------------------------------------------- video band
          The one place on the page that asks for a decision, laid over the
          creek. The deadline and the address are the only two facts here,
          because a countdown someone can act on is the point of the band. */}
      <section
        className="video-band snap"
        style={{ ["--band-still" as string]: "url(/media/creek-poster.jpg)" }}
      >
        <video
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/media/creek-poster.jpg"
          aria-hidden="true"
        >
          <source src="/media/creek-loop.mp4" type="video/mp4" />
        </video>
        <div className="wrap grid gap-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <div className="max-w-[46ch]">
            <span className="eyebrow text-[color:var(--gold-100)]">The next cohort</span>
            <h2 className="display-2 mt-3">
              {cohort
                ? `${cohort.name} — applications ${applicationsOpen ? "close" : "open"} ${
                    cohort.regCloseAt
                      ? formatWat(cohort.regCloseAt, { day: "numeric", month: "long", year: "numeric" })
                      : "soon"
                  }`
                : "Applications open as soon as the dates are confirmed"}
            </h2>
            <p className="mt-3 max-w-[52ch] text-[14.5px] leading-[1.7]">
              Five short steps, about fifteen minutes, and your answers are saved as you type. A
              real panel reads every application and emails the decision with your reference.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {cohort?.regCloseAt && applicationsOpen ? (
              <ApplicationCountdown
                closesAt={cohort.regCloseAt}
                className="text-[color:var(--cream)]"
              />
            ) : null}
            <Link href={APPLY_HREF} className={buttonVariants({ variant: "gold", size: "lg" })}>
              {APPLY_LABEL}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ curriculum */}
      <section className="section snap" id="curriculum">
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
              <BentoGrid className="mt-6">
                {featured.map(({ module, art, tone }, i) => (
                  <Reveal
                    key={module.title}
                    delay={0.07 * i}
                    className={i === 0 ? "md:col-span-2" : i === 2 ? "md:col-span-3" : undefined}
                  >
                    <BentoCard
                      tone={tone}
                      eyebrow={`Month ${String(module.position).padStart(2, "0")}`}
                      name={module.title}
                      description={module.summary}
                      href="/programme"
                      cta={module.facilitator}
                      background={
                        <span className="block h-[168px] w-[168px] text-[color:var(--tint)]">
                          <Art art={art} />
                        </span>
                      }
                      className="h-full"
                    />
                  </Reveal>
                ))}
              </BentoGrid>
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
                Nine modules, one online class each month and assessments in months 3, 6 and 9 — the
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
      <section className="section section-tint snap">
        <div className="wrap grid gap-8 lg:grid-cols-[1.05fr_.95fr] lg:items-start">
          <Reveal>
            <span className="eyebrow eyebrow-line">How it works</span>
            <h2 className="display-2 mt-3.5">From application to graduation.</h2>
            <AnimatedList as="ol" delay={220} className="mt-6 gap-3">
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
            </AnimatedList>
          </Reveal>

          <Reveal delay={0.08}>
            <div className="rounded-3xl border border-border bg-surface p-6 shadow-panel lg:p-8">
              <h3 className="font-display text-[1.15rem] font-bold text-heading">Who can apply</h3>
              <p className="lead mt-2 text-[15px]">
                Curiosity, commitment and a connection to the living world — not just a certificate.
              </p>
              <AnimatedList as="ul" delay={180} className="mt-5 gap-3">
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
              </AnimatedList>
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
        <section className="section snap">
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
              {news.map((item, index) => (
                <Reveal key={item.slug} delay={index * 0.07} className="h-full">
                  <NewsCard publication={item} className="h-full" />
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------------ faq */}
      <section className="section section-tint snap" id="faq">
        <div className="wrap grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:items-start">
          <div>
            <span className="eyebrow eyebrow-line">Questions</span>
            <h2 className="display-2 mt-3.5">Before you apply</h2>
            <p className="lead mt-3">
              Still unsure? Write to us — a real person replies. Or ask the assistant; it only knows
              what this page does.
            </p>
            <a
              href={`mailto:${settings.contactEmail}`}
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
                  {settings.contactEmail}
                </span>
              </span>
            </a>
            {cohort?.regCloseAt && applicationsOpen && (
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
          <AnimatedList as="div" delay={110} className="gap-2.5">
            {FAQ.map((item) => (
              <details key={item.q} className="faq">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </AnimatedList>
        </div>
      </section>
    </>
  );
}
