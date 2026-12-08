import type { CSSProperties } from "react";

/**
 * The six hues the interface is allowed to be saturated with. A component asks
 * for a tone by name and gets both the raw colour (for gradients and icon
 * strokes) and the soft tint (for a chip on a card surface).
 */
export type Tone = "leaf" | "gold" | "clay" | "water" | "moss" | "berry";

export const TONES: readonly Tone[] = ["leaf", "gold", "clay", "water", "moss", "berry"];

/** Sets `--tint`, the hue as an accent, for a component to build its own
 *  surface and border colours from. Bento cards are the reader: the card,
 *  the chip and the CTA all derive from this one variable, so a tone is a
 *  single prop rather than a hand-written colour pair. */
export function toneStyle(tone: Tone): CSSProperties {
  return {
    ["--tint" as string]: `var(--c-${tone})`,
  } as CSSProperties;
}

const SOFT: Record<Tone, string> = {
  leaf: "bg-chroma-leaf-soft text-chroma-leaf",
  gold: "bg-chroma-gold-soft text-chroma-gold",
  clay: "bg-chroma-clay-soft text-chroma-clay",
  water: "bg-chroma-water-soft text-chroma-water",
  moss: "bg-chroma-moss-soft text-chroma-moss",
  berry: "bg-chroma-berry-soft text-chroma-berry",
};

const TEXT: Record<Tone, string> = {
  leaf: "text-chroma-leaf",
  gold: "text-chroma-gold",
  clay: "text-chroma-clay",
  water: "text-chroma-water",
  moss: "text-chroma-moss",
  berry: "text-chroma-berry",
};

/** Chip classes for a tone — kept here so no page hand-writes a colour pair. */
export function toneSoft(tone: Tone): string {
  return SOFT[tone];
}

/** Foreground only, for a figure or sparkline that sits on a plain surface. */
export function toneText(tone: Tone): string {
  return TEXT[tone];
}

/** Deterministic tone for a row in a list, so the same module is the same
 * colour on every page and reload. A hash of the id, not Math.random(). */
export function toneFor(key: string, offset = 0): Tone {
  let sum = offset;
  for (const char of key) sum += char.charCodeAt(0);
  return TONES[sum % TONES.length]!;
}
