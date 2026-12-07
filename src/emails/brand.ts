import { PRODUCTION_ORIGIN } from "@/lib/site";

/**
 * Mail templates cannot use a root-relative image the way a component does — the
 * client fetches it from the public site, so every `<Img>` needs an absolute URL.
 * Two variants, because the header band is forest in the portal and applicant mail
 * and cream in the magic-link card.
 *
 * If `NEXT_PUBLIC_APP_URL` is missing, mail is going to a build that does not serve
 * the asset either; the alt text carries the brand and the mail still reads.
 */
const base = (process.env.NEXT_PUBLIC_APP_URL ?? PRODUCTION_ORIGIN).replace(/\/+$/, "");

/** Cream artwork, for a dark band. */
export const LOGO_ON_DARK = `${base}/brand/lockup-knockout.png`;
/** Forest artwork, for paper. */
export const LOGO_ON_LIGHT = `${base}/brand/lockup.png`;

export const LOGO_ALT = "School of Biodiversity — a PIGD programme";
