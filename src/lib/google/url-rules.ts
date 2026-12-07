/**
 * The allow-list for a class's Meet link, kept free of `server-only` so the form can
 * use the exact same rule the server enforces. Without this split the client would
 * need its own copy of the pattern, and the two would drift into "the form accepted it
 * but the server refused it" — the worst kind of save-button bug.
 */
const MEET_HOSTS = new Set(["meet.google.com", "calendar.google.com"]);

/** A host allow-list, so a stored or pasted link can never point somewhere else. */
export function isGoogleMeetUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && MEET_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * The shape of an actual Meet room, as opposed to any Google URL. Used to warn — not
 * block — when a pasted link is a Calendar entry rather than the join URI.
 */
export function isMeetRoomUrl(value: string): boolean {
  return /^https:\/\/meet\.google\.com\/[a-z0-9-]{8,}$/i.test(value);
}
