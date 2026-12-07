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
] as const;

/** Used when the settings document is unavailable — the public site must not 500 over a contact address. */
export const DEFAULT_CONTACT_EMAIL = "sob@pigd.org";
