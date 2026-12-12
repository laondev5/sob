export const SITE_NAME = "PIGD · School of Biodiversity";

/**
 * One definition so no CTA can point at a route that does not exist. `/apply`
 * redirects back here when registration is shut, so the button stays honest
 * between cohorts instead of promising a form that refuses to open.
 */
export const APPLY_HREF = "/apply";
export const APPLY_LABEL = "Apply for admission";

export const PUBLIC_NAV = [
  { href: "/programme", label: "Programme" },
  { href: "/news", label: "News" },
  { href: "/track", label: "Track application" },
] as const;

/**
 * In the footer of every public page, which is where Google's verification review looks for
 * them: a restricted-scope consent screen cannot be published without a privacy-policy URL,
 * and the review opens the link from the home page rather than typing it in. Both are declared
 * here so `nav.test.ts` can hold them against the filesystem — a policy URL that 404s fails the
 * review and blocks the Meet flow for every facilitator.
 */
export const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy notice" },
  { href: "/terms", label: "Terms of use" },
] as const;

/**
 * Used when the settings document is unavailable — the public site must not 500 over a
 * contact address. `pigds.org` is the organisation's real domain; `pigd.org`, without the
 * "s", is a parked domain owned by somebody else, so a mailto pointing there bounces and a
 * student who writes to it never reaches the office. The fallback below is the address the
 * deployment itself is configured with, so a missing env value prints a real mailbox rather
 * than an older guess. Which mailbox actually receives it stays a deploy value, not a string
 * repeated across components.
 */
export const DEFAULT_CONTACT_EMAIL =
  process.env.CONTACT_EMAIL ?? "sob@schoolofbiodiversity.pigds.org";

/**
 * The last-resort origin when `NEXT_PUBLIC_APP_URL` is missing. An email whose buttons
 * resolve to `localhost` is useless to a student on their phone, so the fallback names the
 * deployment. The env value still wins everywhere; this only stops a misconfigured build from
 * silently mailing links nobody can open.
 */
export const PRODUCTION_ORIGIN = "https://schoolofbiodiversity.pigds.org";
