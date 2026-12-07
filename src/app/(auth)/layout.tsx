import Link from "next/link";
import Image from "next/image";
import { BrandLockupOnDark } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <aside className="relative isolate order-2 flex min-h-[300px] flex-col justify-between overflow-hidden bg-forest-panel p-7 text-forest-panel-foreground lg:order-1 lg:w-[46%] lg:p-10">
        <Image
          src="/images/hero.jpg"
          alt=""
          fill
          priority
          sizes="(min-width: 1024px) 46vw, 100vw"
          className="absolute inset-0 -z-10 h-full w-full object-cover opacity-45"
        />
        <div
          className="absolute inset-0 -z-10 bg-gradient-to-b from-[rgba(7,35,25,0.45)] to-[rgba(7,35,25,0.94)]"
          aria-hidden="true"
        />

        <Link href="/" className="inline-flex w-fit" aria-label="School of Biodiversity — home">
          {/* The panel is forest in both themes, so the cream knockout is the only
              version that stays legible over the photo. */}
          <BrandLockupOnDark height={34} />
        </Link>

        <figure className="max-w-[46ch]">
          <blockquote className="font-display text-[1.45rem] leading-snug lg:text-[1.7rem]">
            “The live classes and field assignments changed how I see my own community.”
          </blockquote>
          <figcaption className="mt-4 flex items-center gap-3 text-[12.5px]">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-accent text-[12px] font-bold text-accent-contrast">
              AY
            </span>
            <span>
              <span className="block font-semibold">Amina Yusuf</span>
              <span className="block text-forest-panel-muted">Cohort C2027 · Student</span>
            </span>
          </figcaption>
        </figure>

        <dl className="flex flex-wrap gap-7">
          {[
            ["9", "months"],
            ["9", "live classes"],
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
