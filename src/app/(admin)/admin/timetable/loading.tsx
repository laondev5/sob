import type { Metadata } from "next";

export const metadata: Metadata = { title: "Timetable & Meet links" };

/**
 * The layout already runs `requireStaff`, so an unauthorised visitor never
 * reaches here — this is the read-state skeleton for a permitted staff member
 * while the cohort, sessions and attendance counts resolve.
 */
export default function TimetableLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-live="polite">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-[7.5rem] animate-pulse rounded-[20px] border border-border bg-surface" />
        ))}
      </div>
      <div className="rounded-[20px] border border-border bg-surface p-5 shadow-panel">
        <div className="h-6 w-48 animate-pulse rounded-lg bg-surface-2" />
        <ul className="mt-4 space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <li key={i} className="h-16 animate-pulse rounded-2xl bg-surface-2" />
          ))}
        </ul>
      </div>
      <p className="sr-only">Loading the timetable…</p>
    </div>
  );
}
