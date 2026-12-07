import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import { Art } from "@/components/illustration";
import { TrackForm } from "@/components/apply/track-form";

export const metadata: Metadata = {
  title: "Track your application",
  description: "Check where your PIGD School of Biodiversity application has reached.",
};

export default async function TrackPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string; email?: string }>;
}) {
  const params = await searchParams;
  return (
    <div className="mx-auto max-w-[76rem] px-4 py-8 sm:px-6 lg:py-12">
      <header className="relative overflow-hidden rounded-[24px] border border-border bg-surface p-5 shadow-panel sm:p-6">
        <div className="relative z-10 max-w-[48ch]">
          <p className="eyebrow">Admissions</p>
          <h1 className="mt-1.5 text-[1.7rem] leading-tight">Where is your application?</h1>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">
            Every file moves through the same four stages, and this page shows you the one yours is on.
          </p>
          <Link
            href="/programme"
            className="press mt-3.5 inline-flex h-10 items-center gap-2 rounded-xl border border-border px-3.5 text-[13px] font-semibold text-heading transition-colors hover:border-accent"
          >
            Not applied yet? Read the programme
            <ArrowRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </Link>
        </div>
        <span aria-hidden="true" className="pointer-events-none absolute -right-6 top-1/2 hidden h-[150px] w-[150px] -translate-y-1/2 text-chroma-water sm:block">
          <Art art="policy" />
        </span>
      </header>

      <div className="mt-6">
        <Suspense fallback={null}>
          <TrackForm initialRef={params.ref ?? ""} initialEmail={params.email ?? ""} />
        </Suspense>
      </div>
    </div>
  );
}
