export type Theme = "light" | "dark";

export const THEME_COOKIE = "sob-theme";
/** A year: the choice should outlive the session, but a cookie is still deletable. */
export const THEME_COOKIE_MAX_AGE = 31_536_000;

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

export function readTheme(value: string | undefined): Theme {
  return isTheme(value) ? value : "light";
}

/** Called from the client only — document.cookie is not available during rendering. */
export function writeThemeCookie(theme: Theme) {
  document.cookie = `${THEME_COOKIE}=${theme};path=/;max-age=${THEME_COOKIE_MAX_AGE};samesite=lax`;
}
