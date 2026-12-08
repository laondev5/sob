import type { ArtKey } from "@/components/illustration";
import { toneFor, type Tone } from "@/components/ui/tint";

/**
 * Curriculum modules carry an `icon` key in the database. It resolves to a
 * drawn illustration and a tone here, in one place, so the same module is the
 * same shape and the same colour on the landing page, the programme page and
 * the student dashboard.
 *
 * The value is data — a key and a tone name — never a component reference,
 * which is what lets a Server Component hand it to a Client Component.
 *
 * The keys are the icons `scripts/seed.ts` actually writes. They used not to
 * be: the map carried `compass`, `line-chart` and `clipboard-check` while the
 * data carried `trees`, `binoculars`, `users` and `cloud-sun`, so four of the
 * nine modules fell through to the default tone and the landing page printed
 * three green cards in a row. Every icon in the seed is named here now, and
 * the fallback no longer has a colour to hand out.
 */
const MODULE_ART: Record<string, { art: ArtKey; tone: Tone }> = {
  sprout: { art: "sprout", tone: "leaf" },
  bug: { art: "binocular", tone: "water" },
  dna: { art: "dna", tone: "berry" },
  trees: { art: "field", tone: "clay" },
  binoculars: { art: "binocular", tone: "gold" },
  users: { art: "live", tone: "moss" },
  compass: { art: "field", tone: "gold" },
  "line-chart": { art: "data", tone: "water" },
  "clipboard-check": { art: "books", tone: "clay" },
  scale: { art: "policy", tone: "water" },
  "cloud-sun": { art: "climate", tone: "berry" },
  "cloud-sun-rain": { art: "climate", tone: "berry" },
  award: { art: "certificate", tone: "gold" },
};

const FALLBACK: ArtKey[] = ["sprout", "binocular", "dna", "field", "data", "climate"];

export function moduleArt(icon: string, position = 1): { art: ArtKey; tone: Tone } {
  const known = MODULE_ART[icon];
  if (known) return known;
  /* An unrecognised icon still gets a stable colour of its own. Hashing the
     key keeps the promise in the comment above — same module, same colour on
     every page and every reload — without a new icon silently joining a green
     run. */
  return { art: FALLBACK[position % FALLBACK.length]!, tone: toneFor(icon) };
}
