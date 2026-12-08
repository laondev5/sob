"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

function parts(ms: number) {
  const clamped = Math.max(0, ms);
  return {
    days: Math.floor(clamped / 86_400_000),
    hours: Math.floor(clamped / 3_600_000) % 24,
    minutes: Math.floor(clamped / 60_000) % 60,
  };
}

/**
 * Stays on the static label until it mounts: server and client clocks differ,
 * and a countdown that hydrates to the wrong number is worse than one that
 * appears a beat late.
 *
 * The colour is inherited, not set. This sits on a photograph in the hero and
 * would otherwise render near-black `text-heading` digits on a near-black scrim,
 * so whoever places it decides what it is written in.
 */
export function ApplicationCountdown({
  closesAt,
  className,
}: {
  closesAt: Date;
  className?: string;
}) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setRemaining(closesAt.getTime() - Date.now());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [closesAt]);

  if (remaining === null) {
    return <span className={cn("text-[13px] opacity-75", className)}>Counting down…</span>;
  }
  if (remaining <= 0) {
    return (
      <span className={cn("text-[13px] opacity-75", className)}>Applications have closed.</span>
    );
  }

  const { days, hours, minutes } = parts(remaining);
  return (
    <span className={cn("flex items-baseline gap-3.5", className)}>
      <Unit value={days} label="days" />
      <Unit value={hours} label="hrs" />
      <Unit value={minutes} label="min" />
    </span>
  );
}

function Unit({ value, label }: { value: number; label: string }) {
  return (
    <span className="inline-flex items-baseline gap-1">
      <b className="font-display text-[1.5rem] font-bold tabular-nums">{value}</b>
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] opacity-70">
        {label}
      </span>
    </span>
  );
}
