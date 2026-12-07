import type { ReactElement } from "react";
import { cn } from "@/lib/utils";

/**
 * Hand-drawn SVG illustrations, not emoji and not raster.
 *
 * Three reasons this matters: an emoji renders in whatever the OS font
 * supplies, so the "illustration" differs between a Kaduna Android and a Lagos
 * MacBook and cannot be recoloured; a raster illustration needs a second asset
 * for dark mode and a network round-trip on first paint; and both go soft when
 * someone scales text to 200%. Inline SVG inherits `currentColor`, scales
 * exactly with the type, and costs nothing to load.
 *
 * Every piece is two-tone: `currentColor` for the body and `--art-accent` for
 * the highlight. Put it on a tinted card and both tones flip with the surface,
 * which is why one drawing works in light mode, dark mode and on a green panel.
 */

type ArtProps = { className?: string };

function svg(className?: string, viewBox = "0 0 120 120") {
  return {
    viewBox,
    className: cn("block h-full w-full", className),
    role: "img" as const,
    "aria-hidden": true,
    focusable: "false" as const,
  };
}

const body = { fill: "currentColor", fillOpacity: 0.16 } as const;
const bodyStrong = { fill: "currentColor", fillOpacity: 0.3 } as const;
const line = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
} as const;
const hair = { ...line, strokeWidth: 1.6, strokeOpacity: 0.65 } as const;
const accent = { fill: "none", stroke: "var(--art-accent)", strokeWidth: 2.4, strokeLinecap: "round" as const } as const;
const accentFill = { fill: "var(--art-accent)", fillOpacity: 0.55 } as const;

export function SproutArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <circle cx="60" cy="58" r="34" {...body} />
      <path d="M60 100V52" {...line} />
      <path d="M60 64C60 44 46 32 26 32c0 22 14 32 34 32Z" {...bodyStrong} />
      <path d="M60 56c0-18 14-30 34-30 0 20-14 30-34 30Z" fill="var(--art-accent)" fillOpacity={0.4} />
      <path d="M30 36c12 6 22 14 30 28M90 30c-12 6-22 14-30 26" {...hair} />
      <path d="M32 104h56" {...accent} />
    </svg>
  );
}

export function BinocularArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <circle cx="60" cy="58" r="34" {...body} />
      <path d="M32 36h20v14H32zM68 36h20v14H68z" {...bodyStrong} />
      <rect x="24" y="44" width="32" height="52" rx="15" {...bodyStrong} />
      <rect x="64" y="44" width="32" height="52" rx="15" {...bodyStrong} />
      <rect x="24" y="44" width="32" height="52" rx="15" {...line} />
      <rect x="64" y="44" width="32" height="52" rx="15" {...line} />
      <path d="M56 60h8" {...line} />
      <circle cx="40" cy="80" r="9" {...accent} />
      <circle cx="80" cy="80" r="9" {...accent} />
    </svg>
  );
}

export function BirdArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <circle cx="58" cy="56" r="34" {...body} />
      <path d="M20 96h76" {...accent} />
      <ellipse cx="54" cy="66" rx="26" ry="20" {...bodyStrong} />
      <ellipse cx="54" cy="66" rx="26" ry="20" {...line} />
      <circle cx="80" cy="48" r="13" {...bodyStrong} />
      <circle cx="80" cy="48" r="13" {...line} />
      <path d="M92 46l14 4-14 5" {...line} />
      <circle cx="84" cy="45" r="2.2" fill="currentColor" />
      <path d="M42 62c10-4 22-2 28 6-8 8-22 8-28 2" {...accent} />
      <path d="M30 60l-16-8 4 18" {...line} />
      <path d="M52 86v8M66 86v8" {...hair} />
    </svg>
  );
}

export function DnaArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <rect x="26" y="18" width="68" height="84" rx="22" {...body} />
      <path d="M44 24c0 20 32 26 32 42s-32 22-32 42" {...line} />
      <path d="M76 24c0 20-32 26-32 42s32 22 32 42" {...line} />
      <path d="M48 38h24M45 54h30M45 78h30M48 94h24" {...accent} />
    </svg>
  );
}

export function ClimateArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <circle cx="88" cy="34" r="13" {...accent} />
      <path d="M88 14v-6M88 60v-6M108 34h6M68 34h-6M103 19l4-4M73 49l-4 4" {...hair} />
      <g {...bodyStrong}>
        <circle cx="44" cy="54" r="15" />
        <circle cx="66" cy="46" r="19" />
        <circle cx="82" cy="58" r="12" />
        <rect x="30" y="56" width="62" height="14" rx="7" />
      </g>
      <path d="M42 82l-5 14M60 82l-5 14M78 82l-5 14" {...line} />
    </svg>
  );
}

export function FieldSiteArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <rect x="18" y="20" width="84" height="80" rx="18" {...body} />
      <path d="M18 78c16-12 28 4 42-6s26 6 42-6" {...line} />
      <path d="M18 92c16-12 28 4 42-6s26 6 42-6" {...bodyStrong} stroke="none" />
      <path d="M46 62l12-22 12 22z" {...accent} />
      <path d="M58 40v34" {...hair} />
      <circle cx="84" cy="42" r="7" {...accent} />
      <path d="M32 78v-14M40 78v-20" {...hair} />
    </svg>
  );
}

export function DataArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <rect x="20" y="24" width="80" height="72" rx="16" {...body} />
      <path d="M32 84V58M50 84V44M68 84V64M86 84V36" {...line} strokeWidth={7} strokeOpacity={0.85} />
      <path d="M32 50l18-14 18 12 20-20" {...accent} />
      <circle cx="88" cy="28" r="4" fill="var(--art-accent)" />
    </svg>
  );
}

export function CertificateArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <rect x="22" y="24" width="76" height="60" rx="12" {...bodyStrong} />
      <rect x="22" y="24" width="76" height="60" rx="12" {...line} />
      <path d="M36 42h32M36 56h48M36 70h24" {...hair} />
      <circle cx="82" cy="78" r="14" {...accentFill} />
      <circle cx="82" cy="78" r="14" {...accent} />
      <path d="M76 90l-4 16 10-6 10 6-4-16" {...accent} />
    </svg>
  );
}

export function BooksArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <rect x="20" y="84" width="80" height="14" rx="6" {...bodyStrong} />
      <rect x="26" y="68" width="68" height="14" rx="6" fill="var(--art-accent)" fillOpacity={0.45} />
      <rect x="32" y="52" width="56" height="14" rx="6" {...bodyStrong} />
      <path d="M20 91h80M26 75h68M32 59h56" {...hair} />
      <path d="M40 52c8-16 26-22 40-18-6 12-20 20-40 18Z" {...body} />
      <path d="M40 52c8-16 26-22 40-18" {...accent} />
      <path d="M56 44c6 2 12 2 18 0" {...hair} />
    </svg>
  );
}

export function LiveClassArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <rect x="18" y="28" width="84" height="56" rx="14" {...bodyStrong} />
      <rect x="18" y="28" width="84" height="56" rx="14" {...line} />
      <path d="M44 48l20 12-20 12z" fill="currentColor" />
      <circle cx="84" cy="44" r="6" {...accentFill} />
      <path d="M46 92h28M60 84v8" {...line} />
      <path d="M24 20c8 6 8 10 0 0M96 20c-8 6-8 10 0 0" {...hair} />
    </svg>
  );
}

export function PolicyArt({ className }: ArtProps) {
  return (
    <svg {...svg(className)}>
      <path d="M60 22v72" {...line} />
      <path d="M32 34h56" {...line} />
      <path d="M32 34l-14 30h28zM88 34l-14 30h28z" {...line} />
      <path d="M18 64a14 14 0 0 0 28 0M74 64a14 14 0 0 0 28 0" fill="var(--art-accent)" fillOpacity={0.35} />
      <path d="M44 96h32" {...accent} />
      <circle cx="60" cy="22" r="5" fill="currentColor" />
    </svg>
  );
}

/**
 * The landing hero composition. Wide viewBox, flat layered depth: sun, ridge
 * lines, a river, three trees and a survey marker. No photograph is used here
 * because a photo of a foreign rainforest is not this programme, whereas a
 * drawn landscape is something we can recolour for dark mode.
 */
export function HeroScene({ className }: ArtProps) {
  return (
    <svg {...svg(className, "0 0 560 420")}>
      <rect width="560" height="420" rx="28" fill="currentColor" fillOpacity={0.05} />
      <circle cx="428" cy="96" r="46" fill="var(--art-accent)" fillOpacity={0.32} />
      <circle cx="428" cy="96" r="46" fill="none" stroke="var(--art-accent)" strokeWidth={2} strokeOpacity={0.55} />
      <path
        d="M0 232c74-46 132 12 196-26s126 22 190-16 118 18 174-14v250H0Z"
        fill="currentColor"
        fillOpacity={0.1}
      />
      <path
        d="M0 296c86-42 150 16 226-16s138 24 196-8 84 10 138-12v172H0Z"
        fill="currentColor"
        fillOpacity={0.18}
      />
      <path
        d="M70 420c26-70 6-104 58-142s96-6 140-44"
        fill="none"
        stroke="var(--art-accent)"
        strokeWidth={9}
        strokeOpacity={0.5}
        strokeLinecap="round"
      />
      <Tree x={112} y={286} s={1} />
      <Tree x={168} y={300} s={0.72} />
      <Tree x={392} y={268} s={0.86} />
      <g fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeOpacity={0.55}>
        <path d="M250 120c8-9 16-9 24 0M282 138c7-8 15-8 22 0M318 112c6-7 12-7 18 0" />
      </g>
      <g>
        <rect x="446" y="236" width="46" height="30" rx="6" fill="currentColor" fillOpacity={0.34} />
        <path d="M442 236l27-18 27 18" fill="none" stroke="var(--art-accent)" strokeWidth={3} strokeLinejoin="round" />
        <rect x="462" y="248" width="14" height="18" rx="3" fill="var(--art-accent)" fillOpacity={0.6} />
      </g>
      <path
        d="M0 372c96-30 174 22 268-8s182 20 292-14v70H0Z"
        fill="currentColor"
        fillOpacity={0.28}
      />
      <g fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeOpacity={0.8}>
        <path d="M46 372c0-30 20-50 50-54-4 32-22 50-50 54Z" />
        <path d="M52 366c14-12 28-22 44-30" strokeOpacity={0.45} />
      </g>
    </svg>
  );
}

function Tree({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 0v-34" stroke="currentColor" strokeWidth={4} strokeLinecap="round" strokeOpacity={0.5} />
      <path d="M0-64l22 34h-44z" fill="currentColor" fillOpacity={0.42} />
      <path d="M0-42l18 28h-36z" fill="currentColor" fillOpacity={0.3} />
    </g>
  );
}

/** Four-point star, used as ornament the way the approved layout does. */
export function Sparkle({ className, style }: ArtProps & { style?: React.CSSProperties }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn("sparkle h-4 w-4", className)}
      style={style}
    >
      <path
        d="M12 0c1.2 6.4 4.4 9.8 12 12-7.6 2.2-10.8 5.6-12 12-1.2-6.4-4.4-9.8-12-12C7.6 9.8 10.8 6.4 12 0Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Registry keyed by string. Server data carries the key and the component is
 * resolved where it renders, because a function reference cannot cross the
 * server/client boundary.
 */
export const ART = {
  sprout: SproutArt,
  binocular: BinocularArt,
  bird: BirdArt,
  dna: DnaArt,
  climate: ClimateArt,
  field: FieldSiteArt,
  data: DataArt,
  certificate: CertificateArt,
  books: BooksArt,
  live: LiveClassArt,
  policy: PolicyArt,
} as const;

export type ArtKey = keyof typeof ART;

/**
 * Narrows a string that came out of the database into a real art key. Seed data
 * and admin forms store the key as text, so the boundary needs a named fallback
 * rather than a cast that lies about what arrived.
 */
export function artKey(value: string, fallback: ArtKey = "books"): ArtKey {
  return Object.hasOwn(ART, value) ? (value as ArtKey) : fallback;
}

export function Art({ art, className }: { art: ArtKey; className?: string }) {
  const Component: (p: ArtProps) => ReactElement = ART[art] ?? SproutArt;
  return <Component className={className} />;
}
