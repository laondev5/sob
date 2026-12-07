"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarClock, LoaderCircle, Megaphone, Calculator } from "lucide-react";
import { toneStyle } from "@/components/ui/tint";
import { announceResultsAction, computeResultsAction, setPublicationDateAction } from "@/lib/actions/results";
import { reportAction, ERROR_DURATION } from "@/lib/toast";
import { toast } from "sonner";

type Props = {
  cohortId: string;
  cohortName: string;
  /** `at` is the ISO date the gate reads, empty when nothing is scheduled. */
  gate: { reached: boolean; label: string; at: string | null };
  releasedCount: number;
  computedCount: number;
};

/**
 * Three separate buttons because three different things can go wrong. Computing
 * writes rows nobody can see, releasing opens the gate, and announcing emails
 * the cohort — an office that wanted one button would eventually press it at the
 * wrong moment and tell two hundred students their marks were out.
 */
export function ResultsControls({ cohortId, cohortName, gate, releasedCount, computedCount }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [release, setRelease] = useState(gate.at ? gate.at.slice(0, 10) : "");
  const [busy, setBusy] = useState<"" | "compute" | "date" | "announce">("");

  function run(key: typeof busy, action: () => Promise<boolean>) {
    start(async () => {
      setBusy(key);
      const ok = await action();
      setBusy("");
      if (ok) router.refresh();
    });
  }

  function compute(withPublish: boolean) {
    return run("compute", async () => {
      const done = await reportAction(
        computeResultsAction({ cohortId, publish: withPublish }),
        (data) =>
          data.published > 0
            ? `Recomputed ${data.computed} record${data.computed === 1 ? "" : "s"} and released ${data.published}.`
            : `Recomputed ${data.computed} record${data.computed === 1 ? "" : "s"}. Still withheld until ${gate.label}.`,
      );
      if (done && withPublish && !gate.reached) {
        toast("You asked to release, but the gate date has not arrived yet.", {
          duration: ERROR_DURATION,
        });
      }
      return done;
    });
  }

  function saveDate(value: string) {
    return run("date", () =>
      reportAction(setPublicationDateAction({ cohortId, publishAt: value }), () =>
        value
          ? `Results for ${cohortName} release on ${new Date(value).toDateString()}.`
          : "Release date cleared — the cohort now follows its last paper's own date.",
      ),
    );
  }

  function announce() {
    return run("announce", () =>
      reportAction(announceResultsAction({ cohortId }), (data) =>
        data.notified === 0
          ? `Nobody was notified — everyone with a released record has already been told (${data.total} released).`
          : `Notified ${data.notified} student${data.notified === 1 ? "" : "s"} that their record is out.`,
      ),
    );
  }

  const disabled = pending || busy !== "";

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="tint-card p-4" style={toneStyle("leaf")}>
        <h3 className="tint-chip flex items-center gap-2 text-[12.5px] font-bold">
          <Calculator className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          Recompute
        </h3>
        <p className="tint-muted mt-1.5 text-[11.5px] leading-relaxed">
          Reads every graded paper, returned assignment and attendance row again. Safe to press — it
          overwrites the same record, it does not add a second one.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => compute(false)}
            disabled={disabled}
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast disabled:opacity-60"
          >
            {busy === "compute" ? <Spinner /> : null}
            Compute only
          </button>
          <button
            type="button"
            onClick={() => compute(true)}
            disabled={disabled}
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-accent px-3 text-[12.5px] font-semibold text-heading transition-colors hover:bg-accent-soft disabled:opacity-60"
          >
            {busy === "compute" ? <Spinner /> : null}
            Compute and release
          </button>
        </div>
        {!gate.reached && computedCount > 0 ? (
          <p className="mt-2 text-[11px] font-semibold text-warning">
            Releasing now changes nothing: the date has not arrived.
          </p>
        ) : null}
      </section>

      <section className="tint-card p-4" style={toneStyle("gold")}>
        <h3 className="tint-chip flex items-center gap-2 text-[12.5px] font-bold">
          <CalendarClock className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          Release date
        </h3>
        <p className="tint-muted mt-1.5 text-[11.5px] leading-relaxed">
          Currently <strong className="tint-chip">{gate.label}</strong>. Until then a computed record
          exists in the database and no student can read it.
        </p>
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void saveDate(release);
          }}
        >
          <label className="sr-only" htmlFor="publish-at">
            Release date for {cohortName}
          </label>
          <input
            id="publish-at"
            type="date"
            value={release}
            onChange={(event) => setRelease(event.target.value)}
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 text-[12.5px] text-fg focus:border-accent focus:outline-none"
          />
          <button
            type="submit"
            disabled={disabled}
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast disabled:opacity-60"
          >
            {busy === "date" ? <Spinner /> : null}
            Save
          </button>
          {gate.at ? (
            <button
              type="button"
              onClick={() => {
                setRelease("");
                void saveDate("");
              }}
              disabled={disabled}
              className="press inline-flex h-9 items-center rounded-lg border border-border px-3 text-[12.5px] font-semibold text-heading disabled:opacity-60"
            >
              Clear
            </button>
          ) : null}
        </form>
      </section>

      <section className="tint-card p-4" style={toneStyle("water")}>
        <h3 className="tint-chip flex items-center gap-2 text-[12.5px] font-bold">
          <Megaphone className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          Tell the cohort
        </h3>
        <p className="tint-muted mt-1.5 text-[11.5px] leading-relaxed">
          {releasedCount > 0
            ? `${releasedCount} released record${releasedCount === 1 ? "" : "s"} in ${cohortName}. Each student is emailed once, ever — pressing this twice sends nothing.`
            : "Nothing has been released yet, so there is nothing to announce."}
        </p>
        <button
          type="button"
          onClick={announce}
          disabled={disabled || releasedCount === 0}
          className="press mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12.5px] font-semibold text-accent-contrast disabled:opacity-60"
        >
          {busy === "announce" ? <Spinner /> : null}
          Announce results
        </button>
      </section>
    </div>
  );
}

function Spinner() {
  return <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2.2} aria-hidden="true" />;
}
