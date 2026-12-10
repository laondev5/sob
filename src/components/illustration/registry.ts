import { ART, type ArtKey } from "@/components/illustration";

/**
 * The `Art` registry as plain data.
 *
 * A Server Component may hand a Client Component a string key — never the
 * component itself, which React cannot serialise — but an editor also needs to
 * *say* what each key looks like, otherwise "field" and "data" are eleven
 * identical chips. This map is that label set, derived from the registry so a new
 * illustration appears in the picker without anyone editing a second list.
 */
export const ART_LABELS: Record<ArtKey, string> = {
  sprout: "Sprout",
  binocular: "Binoculars",
  bird: "Bird",
  dna: "DNA helix",
  climate: "Climate",
  field: "Field site",
  data: "Data chart",
  certificate: "Certificate",
  books: "Books",
  live: "Online class",
  policy: "Policy scales",
};

export const ART_KEYS = Object.keys(ART) as ArtKey[];

/** A stored row can hold anything; the picker falls back rather than rendering blank. */
export function isArtKey(value: string): value is ArtKey {
  return (ART_KEYS as readonly string[]).includes(value);
}
