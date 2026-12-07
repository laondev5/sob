import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Info,
  Mail,
  Sparkles,
  UserRoundCheck,
} from "lucide-react";
import { Art, Sparkle } from "@/components/illustration";
import { ProgrammeAssistant } from "@/components/ai/programme-assistant";
import { ApplicationCountdown } from "@/components/public/application-countdown";
import { NewsCard } from "@/components/public/news-card";
import { TileCarousel, type Tile } from "@/components/public/tile-carousel";
import { CountUp, Reveal } from "@/components/ui/motion";
import { buttonVariants } from "@/components/ui/button";
import { toneSoft, toneStyle, type Tone } from "@/components/ui/tint";
import { moduleArt } from "@/lib/module-art";
import { APPLY_HREF, APPLY_LABEL, DEFAULT_CONTACT_EMAIL } from "@/lib/site";
import { latestNews } from "@/lib/services/publications";
import { currentCohort, listModules, trackCells } from "@/lib/services/programme";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

const TILE_TONES: Tone[] = ["leaf", "gold", "clay", "water"];

export default async function LandingPage() {
  const [cohort, modules, news] = await Promise.all([currentCohort(), listModules(), latestNews(3)]);
  const applicationsClosed =
    !cohort || cohort.status === "completed" || (cohort.regCloseAt && cohort.regCloseAt < new Date());

  const tiles: Tile[] = modules.slice(0, 6).map((module, index) => {
    const { art } = moduleArt(module.icon, module.position);
    return {
      key: module.title,
      label: `Module ${String(module.position).padStart(2, "0")}`,
      title: module.short || module.title,
      body: module.summary,
      art,
      tone: TILE_TONES[index % TILE_TONES.length]!,
    };
  });

  const featured = modules
    .filter((module) => !module.isAssessment)
    .slice(0, 3)
    .map((module) => ({ module, ...moduleArt(module.icon, module.position) }));

  return (
    <>
      {/* ---------------------------------------------------------------- hero */}
      <section className="hero relative overflow-hidden">
        <Sparkle className="left-[6%] top-[14%] h-5 w-5" />
        <Sparkle className="right-[9%] top-[26%] h-3.5 w-3.5" style={{ animationDelay: "1.1s" }} />
        <Sparkle className="left-[18%] top-[62%] h-3 w-3" style={{ animationDelay: "2.2s" }} />
        <Sparkle className="right-[22%] top-[74%] h-4 w-4" style={{ animationDelay: "0.6s" }} />

        <div className="wrap relative">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="rounded-full bg-chroma-berry-soft px-3 py-1 text-[11.5px] font-semibold text-chroma-berry">
              PIGD · SoB
            </span>
            {cohort && (
              <span className="rounded-full bg-chroma-gold-soft px-3 py-1 text-[11.5px] font-semibold text-chroma-gold">
                {formatWat(cohort.startsAt, { month: "short", year: "numeric" })}
              </span>
            )}
          </div>

          <h1 className="display-hero mx-auto mt-4 max-w-[19ch] text-center">
            Study the living world{" "}
            <span
              className="tint-card mx-1 inline-flex h-[1.05em] translate-y-[0.14em] items-center gap-1 px-3.5 align-middle"
              style={toneStyle("gold")}
            >
              <Sparkles className="h-[0.62em] w-[0.62em] text-[#fbf9f2]" strokeWidth={2} aria-hidden="true" />
              <span className="font-display text-[0.52em] font-semibold tracking-tight text-[#fbf9f2]">
                SoB
              </span>
            </span>{" "}
            with Africa&rsquo;s field experts
          </h1>

          <p className="lead mx-auto mt-5 max-w-[58ch] text-center">
            A nine-month, live-online programme for graduates and professionals ready to study,
            conserve and restore biodiversity across Africa.
          </p>

          <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
            <p className="fine max-w-[34ch]">
              With more than <b className="text-heading">{modules.length || 9} taught modules</b>, one
              live class a month and a cohort that stays with you after graduation.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/programme" className={buttonVariants({ variant: "primary", size: "lg" })}>
                Explore the programme
              </Link>
              <Link href={APPLY_HREF} aria-label={APPLY_LABEL} className="tint-card press inline-flex h-13 w-13 items-center justify-center" style={toneStyle("leaf")}>
                <ArrowUpRight className="h-5 w-5 text-[#fbf9f2]" strokeWidth={2.2} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {tiles.length > 0 && (
            <div className="mt-9">
              <TileCarousel tiles={tiles} />
            </div>
          )}
        </div>
      </section>

      {/* ------------------------------------------------------------ stat strip */}
      <section className="wrap">
        <div className="stat-strip">
          {[
            { value: 9, suffix: " months", label: "Part-time, live online", tone: "leaf" as Tone },
            { value: modules.length || 9, suffix: " modules", label: "One per month", tone: "gold" as Tone },
            { value: 1, suffix: " class / month", label: "Led by field experts", tone: "water" as Tone },
            { value: 100, suffix: "% online", label: "Verifiable certificate", tone: "berry" as Tone },
          ].map((item, index) => (
            <Reveal key={item.label} delay={index * 0.06}>
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${toneSoft(item.tone)}`}
                  aria-hidden="true"
                >
                  <span className="h-2 w-2 rounded-full bg-current" />
                </span>
                <div className="min-w-0">
                  <b>
                    <CountUp value={item.value} suffix={item.suffix} />
                  </b>
                  <span>{item.label}</span>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------------------- about */}
      <section className="section" id="about">
        <div className="wrap grid gap-10 lg:grid-cols-[1.05fr_.95fr] lg:items-center">
          <Reveal>
            <span className="eyebrow eyebrow-line">About the school</span>
            <h2 className="display-2 mt-3.5">
              A school for the people who will keep Africa&rsquo;s ecosystems alive.
            </h2>
            <p className="lead mt-4">
              The School of Biodiversity trains a new generation of conservation practitioners —
              combining rigorous science with field craft, community engagement and policy literacy.
              You learn from active researchers, work through real conservation problems, and leave
              able to lead biodiversity work wherever you serve.
            </p>
            <div className="mt-6 grid gap-3.5 sm:grid-cols-2">
              {[
                { art: "binocular" as const, title: "Field-ready skills", body: "Survey methods, monitoring and data collection you can use immediately.", tone: "leaf" as Tone },
                { art: "dna" as const, title: "Conservation science", body: "Ecology, genetics and taxonomy grounded in African ecosystems.", tone: "berry" as Tone },
                { art: "policy" as const, title: "People & policy", body: "Community-led conservation and the law that protects it.", tone: "water" as Tone },
                { art: "certificate" as const, title: "Career pathway", body: "A capstone project, portfolio and a network of practitioners.", tone: "gold" as Tone },
              ].map(({ art, title, body, tone }) => (
                <div
                  key={title}
                  className="lift rounded-2xl border border-border bg-surface p-5 shadow-panel"
                >
                  <span
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${toneSoft(tone)}`}
                    aria-hidden="true"
                  >
                    <span className="h-7 w-7">
                      <Art art={art} />
                    </span>
                  </span>
                  <div className="mt-3 text-[14px] font-semibold text-heading">{title}</div>
                  <p className="fine mt-1">{body}</p>
                </div>
              ))}
            </div>
          </Reveal>

          <Reveal delay={0.1}>
            <div className="relative rounded-[28px] border border-border bg-surface p-4 shadow-float">
              <span className="drift block aspect-[4/3.2] w-full text-[color:var(--chroma-leaf)]">
                <Art art="field" />
              </span>
              <div className="mt-1 grid grid-cols-3 gap-3 px-1 pb-1">
                {(["sprout", "climate", "data"] as const).map((art, i) => (
                  <span
                    key={art}
                    className={`tint-card flex h-16 items-center justify-center p-2.5`}
                    style={toneStyle(TILE_TONES[i + 1]!)}
                    aria-hidden="true"
                  >
                    <span className="h-full w-full text-[#f7f4ea]">
                      <Art art={art} />
                    </span>
                  </span>
                ))}
              </div>
              <div className="absolute -bottom-5 -left-2 max-w-[290px] rounded-2xl border border-border bg-surface p-4 shadow-panel sm:-left-6">
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-accent-strong">
                  Field practicum
                </div>
                <p className="mt-1.5 text-[13.5px] text-heading">
                  Monthly live classes are paired with guided field assignments you can complete
                  locally.
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------------------ curriculum */}
      <section className="section section-tint" id="curriculum">
        <div className="wrap">
          <div className="rounded-[28px] border border-border bg-surface p-5 shadow-panel sm:p-7 lg:p-9">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <h2 className="display-2">The curriculum</h2>
              <p className="fine max-w-[44ch]">
                This is some of the material that will be taught across the nine months. Each module
                has a scheme of work, a live session and assignments.
              </p>
            </div>

            <div className="month-track my-7">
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

            <div className="grid gap-4 md:grid-cols-3">
              {featured.map(({ module, art, tone }, i) => {
                const featuredCard = i === 1;
                return (
                  <Link
                    key={module.title}
                    href="/programme"
                    style={toneStyle(tone)}
                    className={
                      featuredCard
                        ? "tint-card lift no-underline p-5"
                        : "lift rounded-[20px] border border-border bg-surface p-5 no-underline shadow-panel"
                    }
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span
                        className={
                          featuredCard
                            ? "text-[13.5px] font-semibold leading-snug text-[#fbf9f2]"
                            : "text-[13.5px] font-semibold leading-snug text-heading"
                        }
                      >
                        <span
                          className={`block text-[10.5px] font-bold uppercase tracking-[0.14em] ${
                            featuredCard ? "text-[#f7f4ea]/70" : "text-muted-foreground"
                          }`}
                        >
                          Month {String(module.position).padStart(2, "0")}
                        </span>
                        {module.title}
                      </span>
                      <span
                        className={
                          featuredCard
                            ? "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#fbf9f2]/18 text-[#fbf9f2]"
                            : "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-heading"
                        }
                        aria-hidden="true"
                      >
                        <ArrowUpRight className="h-4 w-4" strokeWidth={2.2} />
                      </span>
                    </span>
                    <p
                      className={
                        featuredCard
                          ? "clamp-2 mt-2 text-[12.5px] leading-snug text-[#f7f4ea]/80"
                          : "fine clamp-2 mt-2"
                      }
                    >
                      {module.summary}
                    </p>
                    <span
                      className={
                        featuredCard
                          ? "mt-3 block h-[104px] w-full text-[#f7f4ea]"
                          : "mt-3 block h-[104px] w-full text-[color:var(--chroma)]"
                      }
                      aria-hidden="true"
                    >
                      <Art art={art} />
                    </span>
                    <span
                      className={
                        featuredCard
                          ? "mt-2 block truncate text-[11.5px] text-[#f7f4ea]/70"
                          : "fine mt-2 block truncate"
                      }
                    >
                      {module.facilitator}
                    </span>
                  </Link>
                );
              })}
              {featured.length === 0 && (
                <p className="fine md:col-span-3">
                  The curriculum is being finalised for the next cohort — check the programme page for
                  updates.
                </p>
              )}
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
              <span className="flex items-center gap-1.5" aria-hidden="true">
                {TILE_TONES.map((tone, i) => (
                  <span
                    key={tone}
                    style={toneStyle(tone)}
                    className={`h-2 w-2 rounded-full ${i === 1 ? "bg-[color:var(--tint)]" : "bg-border"}`}
                  />
                ))}
              </span>
              <Link href="/programme" className={buttonVariants({ variant: "outline" })}>
                Full curriculum
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ admissions */}
      <section className="section">
        <div className="wrap">
          <div className="mb-8 max-w-[620px]">
            <span className="eyebrow eyebrow-line">Admissions</span>
            <h2 className="display-2 mt-3.5">Who can apply</h2>
            <p className="lead mt-3">
              We look for curiosity, commitment and a connection to the living world — not just a
              certificate.
            </p>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Reveal className="h-full">
              <div className="h-full rounded-3xl border border-border bg-surface p-6 shadow-panel lg:p-8">
                <div className="mb-4 flex items-center gap-3">
                  <span
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${toneSoft("leaf")}`}
                    aria-hidden="true"
                  >
                    <UserRoundCheck className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <h3 className="font-display text-[1.15rem] text-heading">Eligibility</h3>
                </div>
                <ul className="space-y-3">
                  {[
                    "A secondary school certificate (O’Level) or equivalent.",
                    "Access to a stable internet connection for live classes.",
                    "A passport photograph and a valid email address.",
                    "Commitment to attend one live class each month for nine months.",
                  ].map((item) => (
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
                <div className="notice notice-info mt-4">
                  <Info aria-hidden="true" />
                  <span>
                    Applications are reviewed within 10 working days. You receive a reference number
                    immediately.
                  </span>
                </div>
              </div>
            </Reveal>

            <Reveal delay={0.08} className="h-full">
              <div className="h-full rounded-3xl border border-border bg-surface p-6 shadow-panel lg:p-8">
                <div className="mb-4 flex items-center gap-3">
                  <span
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${toneSoft("gold")}`}
                    aria-hidden="true"
                  >
                    <BookOpen className="h-5 w-5" strokeWidth={1.9} />
                  </span>
                  <h3 className="font-display text-[1.15rem] text-heading">What you&rsquo;ll need</h3>
                </div>
                <ul className="divide-y divide-border">
                  {[
                    { title: "O’Level certificate", note: "PDF, JPG or PNG · up to 5 MB", kind: "Upload", tone: "water" as Tone },
                    { title: "Passport photograph", note: "JPG or PNG · up to 3 MB", kind: "Upload", tone: "clay" as Tone },
                    { title: "A short statement", note: "Why you want to join the school", kind: "Write", tone: "moss" as Tone },
                  ].map((item) => (
                    <li key={item.title} className="flex items-center gap-3 py-3">
                      <span
                        className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${toneSoft(item.tone)}`}
                        aria-hidden="true"
                      >
                        <span className="h-5 w-5">
                          <Art art="books" />
                        </span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px] font-semibold text-heading">
                          {item.title}
                        </div>
                        <div className="fine truncate">{item.note}</div>
                      </div>
                      <span className="shrink-0 rounded-full border border-border bg-neutral-soft px-2.5 py-1 text-[11px] font-semibold text-neutral">
                        {item.kind}
                      </span>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/programme"
                  className={`${buttonVariants({ variant: "primary" })} mt-4 w-full`}
                >
                  See the full curriculum
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- how it works */}
      <section className="section section-tint">
        <div className="wrap">
          <div className="mb-8 max-w-[600px]">
            <span className="eyebrow eyebrow-line">How it works</span>
            <h2 className="display-2 mt-3.5">From application to graduation</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { title: "Apply online", body: "Complete the form and upload your documents. Takes about 15 minutes.", tone: "leaf" as Tone },
              { title: "Get reviewed", body: "Our team reviews your application and emails the decision with your student ID.", tone: "gold" as Tone },
              { title: "Activate your portal", body: "Set your password, join the community and meet your cohort.", tone: "water" as Tone },
              { title: "Learn & graduate", body: "Attend live classes, submit work and earn a verifiable certificate.", tone: "berry" as Tone },
            ].map((step, index) => (
              <Reveal key={step.title} delay={index * 0.07} className="h-full">
                <div
                  style={toneStyle(step.tone)}
                  className="lift h-full rounded-[20px] border border-border bg-surface p-5 shadow-panel"
                >
                  <span
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl font-display text-[15px] font-semibold text-[color:var(--tint)]"
                    style={{ background: "color-mix(in srgb, var(--tint) 14%, transparent)" }}
                    aria-hidden="true"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-3 font-display text-[1.1rem] text-heading">{step.title}</h3>
                  <p className="fine mt-1.5">{step.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------------- news */}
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
          {news.length === 0 ? (
            <p className="fine">No stories have been published yet.</p>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {news.map((item) => (
                <NewsCard key={item.slug} publication={item} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ----------------------------------------------------------------- faq */}
      <section className="section section-tint" id="faq">
        <div className="wrap grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:items-start">
          <div>
            <span className="eyebrow eyebrow-line">Questions</span>
            <h2 className="display-2 mt-3.5">Frequently asked</h2>
            <p className="lead mt-3">
              Everything you need to know before applying. Still unsure? Write to us — a real person
              replies.
            </p>
            <div className="mt-5 rounded-2xl border border-border bg-surface p-5 shadow-panel">
              <div className="flex items-center gap-3">
                <span
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${toneSoft("clay")}`}
                  aria-hidden="true"
                >
                  <Mail className="h-5 w-5" strokeWidth={1.9} />
                </span>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-heading">Admissions office</div>
                  <a href={`mailto:${DEFAULT_CONTACT_EMAIL}`} className="fine truncate text-[color:var(--success-text)]">
                    {DEFAULT_CONTACT_EMAIL}
                  </a>
                </div>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-border bg-surface px-4 py-3 text-[12.5px] text-muted-foreground">
              <CalendarDays className="h-4 w-4 shrink-0 text-chroma-water" strokeWidth={1.9} aria-hidden="true" />
              {cohort && !applicationsClosed ? (
                <span>
                  Applications close{" "}
                  <b className="text-heading">
                    {formatWat(cohort.regCloseAt, { day: "numeric", month: "long", year: "numeric" })}
                  </b>
                </span>
              ) : (
                <span>Applications for the next cohort are not open yet.</span>
              )}
            </div>
            <div className="mt-4">
              <ProgrammeAssistant />
            </div>
          </div>
          <div className="space-y-2.5">
            {[
              {
                q: "Do I need a science degree to apply?",
                a: "No. A secondary school certificate is the minimum. The programme is designed for motivated graduates and professionals from any discipline who want to work in biodiversity.",
              },
              {
                q: "How are the live classes delivered?",
                a: "One live class each month over Google Meet, facilitated by a subject expert. Sessions are recorded for revision, and class links appear in your student portal.",
              },
              {
                q: "How much time should I commit each week?",
                a: "Expect 4–6 hours per week: the monthly live session, readings, assignments and preparation for assessments.",
              },
              {
                q: "What happens after I apply?",
                a: "You receive a reference number immediately, then a decision by email within 10 working days. Admitted students receive a student ID and an activation link.",
              },
              {
                q: "Is there a certificate at the end?",
                a: "Yes. Graduates receive a PIGD certificate with a unique verification number that anyone can check on our public verification page.",
              },
            ].map((item) => (
              <details key={item.q} className="faq">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- closing band */}
      <section className="section">
        <div className="wrap">
          <div className="relative overflow-hidden rounded-[32px] border border-border bg-surface px-6 py-12 text-center shadow-panel sm:px-10">
            <Sparkle className="left-[10%] top-[18%] h-5 w-5" />
            <Sparkle className="right-[12%] top-[30%] h-3.5 w-3.5" style={{ animationDelay: "1.4s" }} />
            <Sparkle className="bottom-[16%] left-[24%] h-3 w-3" style={{ animationDelay: "0.7s" }} />
            <p className="text-[12px] font-semibold tracking-[0.1em] text-chroma-gold uppercase">
              – School of Biodiversity –
            </p>
            <h2 className="display-2 mx-auto mt-4 max-w-[26ch]">
              Helps you learn and hone your skills through a trusted{" "}
              <span className="marker">conservation community</span>
            </h2>
            <p className="lead mx-auto mt-4 max-w-[54ch]">
              Come join us and not only increase your knowledge, but also your network — we are one
              team working on the same living world.
            </p>
            {cohort && !applicationsClosed && (
              <div className="mx-auto mt-7 inline-flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3">
                <span className="text-[12.5px] font-semibold text-heading">
                  {cohort.name} closes in
                </span>
                <ApplicationCountdown closesAt={cohort.regCloseAt} />
              </div>
            )}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link href={APPLY_HREF} className={buttonVariants({ variant: "gold", size: "lg" })}>
                {APPLY_LABEL}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/sign-in" className={buttonVariants({ variant: "outline", size: "lg" })}>
                I already have an account
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
