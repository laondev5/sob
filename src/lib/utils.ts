import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** `${n} ${one|many}` — the count and the noun must never disagree in a sentence about records. */
export function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function formatWat(date: Date, options: Intl.DateTimeFormatOptions = {}) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    ...options,
  }).format(date);
}

/**
 * The programme calendar day for an instant, as `YYYY-MM-DD`. Built from
 * formatToParts rather than a locale string so the shape never depends on
 * whether en-GB writes `05/12/2026` or `12/05/2026`.
 */
export function watDayKey(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export function relativeTime(date: Date) {
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return formatWat(date, { day: "numeric", month: "short" });
}

/**
 * Relative to a deadline still ahead. `relativeTime` is past-tense only, so a future
 * close date rendered with it read "just now" — a working deadline looking expired.
 */
export function timeUntil(date: Date) {
  const minutes = Math.round((date.getTime() - Date.now()) / 60_000);
  if (minutes <= -1) return relativeTime(date);
  if (minutes < 1) return "now";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours} h`;
  const days = Math.round(hours / 24);
  if (days <= 30) return `in ${days} d`;
  return formatWat(date, { day: "numeric", month: "short" });
}
