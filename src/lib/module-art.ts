import type { ArtKey } from "@/components/illustration";
import type { Tone } from "@/components/ui/tint";

/**
 * Curriculum modules carry an `icon` key in the database. It resolves to a
 * drawn illustration and a tone here, in one place, so the same module is the
 * same shape and the same colour on the landing page, the programme page and
 * the student dashboard.
 *
 * The value is data — a key and a tone name — never a component reference,
 * which is what lets a Server Component hand it to a Client Component.
 */
const MODULE_ART: Record<string, { art: ArtKey; tone: Tone }> = {
  sprout: { art: "sprout", tone: "leaf" },
  bug: { art: "binocular", tone: "moss" },
  dna: { art: "dna", tone: "berry" },
  compass: { art: "field", tone: "gold" },
  "line-chart": { art: "data", tone: "water" },
  "clipboard-check": { art: "books", tone: "clay" },
  scale: { art: "policy", tone: "water" },
  "cloud-sun-rain": { art: "climate", tone: "moss" },
  award: { art: "certificate", tone: "gold" },
};

const FALLBACK: ArtKey[] = ["sprout", "binocular", "dna", "field", "data", "climate"];

export function moduleArt(icon: string, position = 1): { art: ArtKey; tone: Tone } {
  const known = MODULE_ART[icon];
  if (known) return known;
  const art = FALLBACK[position % FALLBACK.length]!;
  return { art, tone: "leaf" };
}
