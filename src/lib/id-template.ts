/**
 * The one template renderer, kept out of `refs.ts` because that module reaches for
 * `node:crypto` and the database. `/admin/cohorts` previews a registration id while the
 * template is being typed, and a preview written separately from the real thing is a
 * preview that can lie.
 */
export function renderId(template: string, seq: number, vars: Record<string, string> = {}) {
  let out = template;
  for (const [key, value] of Object.entries(vars)) {
    out = out.replaceAll(`{${key}}`, value);
  }
  const token = /\{seq(?::(\d+))?\}/.exec(out);
  if (token) {
    const width = token[1] ? Number(token[1]) : 3;
    out = out.replace(token[0], String(seq).padStart(Math.min(Math.max(width, 1), 8), "0"));
  } else {
    out = `${out}-${String(seq).padStart(4, "0")}`;
  }
  return out.replace(/\{[^}]+\}/g, "").replace(/\/{2,}/g, "/");
}
