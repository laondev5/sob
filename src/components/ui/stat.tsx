import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { CountUp, Reveal } from "@/components/ui/motion";
import { Spark } from "@/components/ui/spark";
import { toneStyle, type Tone } from "@/components/ui/tint";
import { cn } from "@/lib/utils";

/**
 * A single number with its provenance. `foot` is where the qualifier goes —
 * a metric with no context invites a wrong decision, so the label alone is not
 * considered a finished tile.
 *
 * `tone` is colour, not decoration: the same metric keeps the same hue across
 * the portal so a person scanning two dashboards is reading the same language.
 * A numeric `value` counts up on entry; a string stays exactly as written,
 * because "—" or "9+" is not a number to animate.
 *
 * The tile is a saturated card rather than a white one with a coloured icon.
 * Four cream cards in a grid read as one grey block; the hue is what makes the
 * row scannable, and it is the same surface language as the module cards on the
 * landing page.
 */
export function Stat({
  label,
  value,
  foot,
  href,
  tone = "leaf",
  icon: Icon,
  spark,
  emphasis = false,
}: {
  label: string;
  value: string | number;
  foot: string;
  href?: string;
  tone?: Tone;
  icon?: LucideIcon;
  spark?: number[];
  emphasis?: boolean;
}) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="tint-muted text-[11px] font-bold uppercase tracking-[0.12em]">{label}</p>
        {Icon && (
          <span
            className="tint-chip inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
            aria-hidden="true"
          >
            <Icon className="h-4 w-4" strokeWidth={2} />
          </span>
        )}
      </div>
      <p
        className={cn(
          "mt-2 truncate font-display text-[1.65rem] leading-none",
          emphasis && "text-[1.8rem]",
        )}
      >
        {typeof value === "number" ? <CountUp value={value} /> : value}
      </p>
      <p
        className={cn(
          "tint-muted mt-1.5 text-[12px] leading-snug",
          emphasis && "font-semibold",
        )}
      >
        {foot}
      </p>
      {spark && (
        <span className="mt-2.5 block">
          <Spark points={spark} label={`${label} trend`} />
        </span>
      )}
    </>
  );

  /* `--tint` goes on the card element itself, never a wrapper: .tint-card
     declares its own default, and a declaration on the element always beats an
     inherited custom property, so a wrapper's value is silently discarded and
     every tile comes out leaf-green. */
  const classes = "tint-card lift block p-4";

  return (
    <Reveal className="h-full">
      {href ? (
        <Link href={href} style={toneStyle(tone)} className={cn(classes, "press")}>
          {inner}
        </Link>
      ) : (
        <div style={toneStyle(tone)} className={classes}>
          {inner}
        </div>
      )}
    </Reveal>
  );
}
