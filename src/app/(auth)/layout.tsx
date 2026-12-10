import Link from "next/link";
import Image from "next/image";
import { BrandLockupOnDark } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <aside className="relative isolate order-2 flex min-h-[300px] flex-col justify-between overflow-hidden bg-forest-panel p-7 text-forest-panel-foreground lg:order-1 lg:w-[46%] lg:p-10">
        {/* The poster stays underneath so a reduced-motion reader gets the
            still rather than a flat panel; the loop paints over it. */}
        <Image
          src="/media/forest-poster.jpg"
          alt=""
          fill
          priority
          sizes="(min-width: 1024px) 46vw, 100vw"
          className="absolute inset-0 -z-10 h-full w-full object-cover opacity-45"
        />
        <video
          className="absolute inset-0 -z-10 h-full w-full object-cover opacity-45 motion-reduce:hidden"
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
        <div
          className="absolute inset-0 -z-10 bg-gradient-to-b from-[rgba(7,35,25,0.45)] to-[rgba(7,35,25,0.94)]"
          aria-hidden="true"
        />

        <Link href="/" className="inline-flex w-fit" aria-label="School of Biodiversity — home">
          {/* The panel is forest in both themes, so the cream knockout is the only
              version that stays legible over the photo. */}
          <BrandLockupOnDark height={34} />
        </Link>

        {/* No testimonial here, on purpose. The first cohort has not graduated, so
            any quoted student would be invented — and this is the screen an
            applicant stares at before they have been accepted. What is true is the
            organisation behind the school, so that is what the panel says. */}
        <p className="max-w-[46ch] font-display text-[1.35rem] leading-snug lg:text-[1.55rem]">
          The School of Biodiversity is PIGD&rsquo;s work since 2014, turned into a syllabus.
        </p>
        <p className="mt-3 max-w-[46ch] text-[12.5px] leading-relaxed text-forest-panel-muted">
          Prime Initiative for Green Development — environmental justice with communities across
          Nigeria, from Port Harcourt outward.
        </p>

        <dl className="flex flex-wrap gap-7">
          {[
            ["9", "months"],
            ["9", "online classes"],
            ["1", "cohort community"],
          ].map(([value, label]) => (
            <div key={label}>
              <dt className="sr-only">{label}</dt>
              <dd className="font-display text-[1.4rem] leading-none">{value}</dd>
              <dd className="mt-1 text-[11px] uppercase tracking-[0.12em] text-forest-panel-muted">{label}</dd>
            </div>
          ))}
        </dl>
      </aside>

      <main id="main" className="order-1 flex flex-1 items-center justify-center px-5 py-10 lg:order-2 lg:px-10">
        <div className="w-full max-w-[420px]">{children}</div>
      </main>
    </div>
  );
}
