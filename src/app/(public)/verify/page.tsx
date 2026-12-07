import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, CircleCheck, Lock } from "lucide-react";
import { Art, Sparkle } from "@/components/illustration";
import { VerifyForm } from "@/components/public/verify-form";
import { programmeSetting } from "@/lib/services/programme";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verify a certificate",
  description:
    "Check that a PIGD School of Biodiversity certificate is genuine by serial number or verification link.",
  alternates: { canonical: "/verify" },
};

const PROVES = [
  "The school issued this serial to this person on this date.",
  "The award and the cohort named on the document are the ones on our register.",
  "The certificate has not been withdrawn by the programme office.",
];

const NOT_PROVEN = [
  "Marks, grades or attendance for any individual.",
  "Contact details — those come from the graduate, not from us.",
  "That the holder is the person presenting the document.",
];

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const params = await searchParams;
  const settings = await programmeSetting();

  return (
    <div className="wrap py-8 lg:py-12">
      <header className="relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6 lg:p-8">
        <Sparkle className="right-[30%] top-6 h-3.5 w-3.5" />
        <div className="relative z-10 max-w-[54ch]">
          <p className="eyebrow eyebrow-line">Certificate check</p>
          <h1 className="display-2 mt-3">Is this certificate real?</h1>
          <p className="lead mt-3">
            Employers, institutions and graduates can confirm any School of Biodiversity award in a
            few seconds. Enter the serial printed on the document, or paste the verification link you
            were given.
          </p>
          <Link
            href="/programme"
            className="press mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent"
          >
            About the programme
            <ArrowRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </Link>
        </div>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-8 top-1/2 hidden h-[170px] w-[170px] -translate-y-1/2 text-chroma-gold md:block"
        >
          <Art art="certificate" />
        </span>
      </header>

      <div className="mt-6">
        <Suspense fallback={<VerifyFallback />}>
          <VerifyForm initialCode={params.code ?? ""} />
        </Suspense>
      </div>

      <section className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
          <h2 className="text-[1.05rem] text-heading">What a valid result proves</h2>
          <ul className="mt-3 space-y-2.5">
            {PROVES.map((line) => (
              <li key={line} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-fg">
                <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
                <span className="min-w-0 break-words">{line}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[24px] border border-border bg-surface-2 p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-[1.05rem] text-heading">
            <Lock className="h-4 w-4 text-muted-foreground" strokeWidth={1.9} aria-hidden="true" />
            What it deliberately does not show
          </h2>
          <ul className="mt-3 space-y-2.5">
            {NOT_PROVEN.map((line) => (
              <li key={line} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-muted-foreground">
                <span
                  aria-hidden="true"
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground"
                />
                <span className="min-w-0 break-words">{line}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">
            Verification is limited to what is printed on the certificate. A record we cannot match
            says only that — it never reveals whether a similar serial exists.
          </p>
        </div>
      </section>

      <p className="mt-6 text-[12.5px] text-muted-foreground">
        Something wrong on a certificate? Write to{" "}
        <a
          href={`mailto:${settings.contactEmail}`}
          className="font-semibold text-accent-strong underline underline-offset-4"
        >
          {settings.contactEmail}
        </a>
        .
      </p>
    </div>
  );
}

/**
 * The form is a client component, so the first paint of its two panels is a
 * skeleton rather than a blank band — and never an `opacity: 0` wrapper, which is
 * how a reveal library once shipped invisible sections to this site.
 */
function VerifyFallback() {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {[0, 1].map((index) => (
        <div
          key={index}
          aria-hidden="true"
          className="animate-pulse rounded-[24px] border border-border bg-surface-2 p-5"
        >
          <div className="h-3 w-24 rounded-full bg-border" />
          <div className="mt-3 h-4 w-3/4 rounded-full bg-border" />
          <div className="mt-6 h-11 w-full rounded-xl bg-border" />
          <div className="mt-3 h-11 w-full rounded-xl bg-border" />
        </div>
      ))}
    </div>
  );
}
