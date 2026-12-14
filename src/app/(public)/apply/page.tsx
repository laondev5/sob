import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight, ShieldCheck, Upload, Wifi } from "lucide-react";
import { Art, Sparkle } from "@/components/illustration";
import { Badge } from "@/components/ui/badge";
import { Reveal } from "@/components/ui/motion";
import { ApplicationWizard } from "@/components/apply/application-wizard";
import { registrationState } from "@/lib/services/applications";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Apply to the School of Biodiversity",
  description:
    "Apply for a place on the School of Biodiversity. Nine months, live online, one class a month — open to students in every country.",
};

const ELIGIBILITY = [
  {
    icon: Upload,
    title: "A secondary school certificate",
    body: "A school-leaving certificate or its equivalent. A clear photograph of the original is accepted — we verify later.",
    tone: "text-chroma-leaf",
    chip: "bg-chroma-leaf-soft",
  },
  {
    icon: Wifi,
    title: "Stable enough for one online class a month",
    body: "Classes are recorded, and the materials work offline, but the monthly session is online.",
    tone: "text-chroma-water",
    chip: "bg-chroma-water-soft",
  },
  {
    icon: ShieldCheck,
    title: "A passport photograph and your details",
    body: "Your certificate and photograph are stored privately and seen only by the admissions panel.",
    tone: "text-chroma-gold",
    chip: "bg-chroma-gold-soft",
  },
];

export default async function ApplyPage() {
  const state = await registrationState();
  if (!state.cohort) redirect("/programme?note=no-cohort");

  const closesOn = formatWat(state.cohort.regCloseAt, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  if (!state.open) {
    return (
      <div className="mx-auto max-w-[46rem] px-4 py-14 sm:px-6">
        <div className="relative overflow-hidden rounded-[24px] border border-border bg-surface p-6 text-center shadow-panel sm:p-9">
          <span aria-hidden="true" className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 text-chroma-water opacity-40">
            <Art art="data" />
          </span>
          <Badge tone="neutral">Registration {state.reason === "not_started" ? "opens soon" : "closed"}</Badge>
          <h1 className="relative mt-3 text-[1.6rem] leading-tight">
            {state.reason === "not_started"
              ? `Applications for ${state.cohort.name} open ${formatWat(state.cohort.regOpenAt, { day: "numeric", month: "long" })}`
              : `The window for ${state.cohort.name} has closed`}
          </h1>
          <p className="relative mx-auto mt-2 max-w-[40ch] text-[13.5px] leading-relaxed text-muted-foreground">
            {state.reason === "not_started"
              ? "Read the curriculum while you wait, and set a reminder — the window stays open for three weeks only."
              : "We review admissions on a rolling basis and open a new cohort each year. Leave your details on the programme page and we will write when the next window opens."}
          </p>
          <Link
            href="/programme"
            className="press relative mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast"
          >
            Read the programme
            <ArrowRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[76rem] px-4 py-8 sm:px-6 lg:py-12">
      <header className="max-w-[52ch]">
        <p className="eyebrow">{state.cohort.name} · {closesOn} deadline</p>
        <h1 className="mt-2 text-[1.9rem] leading-[1.15] sm:text-[2.3rem]">Apply to the School of Biodiversity</h1>
        <p className="mt-2.5 text-[14px] leading-relaxed text-muted-foreground">
          Five short steps. Nothing is submitted until you press the last button, and what you type is
          kept on this device so a dropped connection never costs you your answers.
        </p>
      </header>

      <section className="mt-6 grid gap-3 sm:grid-cols-3" aria-label="What you need before you start">
        {ELIGIBILITY.map((item, i) => {
          const Icon = item.icon;
          return (
            <RevealTile key={item.title} delay={i * 0.05}>
              <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.chip} ${item.tone}`}>
                <Icon className="h-4.5 w-4.5" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <p className="mt-2.5 text-[13px] font-semibold text-heading">{item.title}</p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{item.body}</p>
            </RevealTile>
          );
        })}
      </section>

      <div className="mt-6">
        <Suspense fallback={null}>
          <ApplicationWizard closesOn={closesOn} />
        </Suspense>
      </div>
    </div>
  );
}

function RevealTile({ children, delay }: { children: React.ReactNode; delay: number }) {
  return (
    <Reveal delay={delay}>
      <div className="relative h-full rounded-2xl border border-border bg-surface p-4 shadow-panel">
        <Sparkle className="right-3 top-3 h-2.5 w-2.5" />
        {children}
      </div>
    </Reveal>
  );
}
