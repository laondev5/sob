"use client";

import { useEffect, useState } from "react";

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
 */
export function ApplicationCountdown({ closesAt }: { closesAt: Date }) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setRemaining(closesAt.getTime() - Date.now());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [closesAt]);

  if (remaining === null) {
    return <div className="mt-2 text-[13px] text-muted-foreground">Counting down…</div>;
  }
  if (remaining <= 0) {
    return <div className="mt-2 text-[13px] text-muted-foreground">Applications have closed.</div>;
  }

  const { days, hours, minutes } = parts(remaining);
  return (
    <div className="mt-2 flex items-baseline gap-3 text-heading">
      <Unit value={days} label="days" />
      <Unit value={hours} label="hrs" />
      <Unit value={minutes} label="min" />
    </div>
  );
}

function Unit({ value, label }: { value: number; label: string }) {
  return (
    <span className="inline-flex items-baseline gap-1">
      <b className="font-display text-[1.35rem] font-medium tabular-nums">{value}</b>
      <span className="text-[11px] text-muted-foreground">{label}</span>
    </span>
  );
}
