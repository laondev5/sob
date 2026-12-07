"use client";

import * as Sentry from "@sentry/nextjs";
import { TriangleExclamationPoint } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Shared by every route group's `error.tsx`.
 *
 * A boundary that swallows an error keeps it out of `window.onerror`, so
 * nothing reaches Sentry unless this component reports it — which is the real
 * reason the three boundaries share one file. The reference code is the event
 * id: a student can read it to the office over the phone and the issue is
 * found, rather than the crash being described and guessed at.
 */
export function RouteError({
  error,
  reset,
  homeHref = "/",
  homeLabel = "Back to the start",
  detail = "This is usually a brief database hiccup. Nothing you have written is lost — try again.",
}: {
  error: Error & { digest?: string };
  reset: () => void;
  homeHref?: string;
  homeLabel?: string;
  detail?: string;
}) {
  const [eventId, setEventId] = useState<string | null>(null);

  useEffect(() => {
    setEventId(Sentry.captureException(error));
  }, [error]);

  return (
    <div className="wrap section">
      <div className="mx-auto max-w-lg rounded-3xl border border-border bg-surface p-8 text-center shadow-panel">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-warning-soft text-warning">
          <TriangleExclamationPoint className="h-5 w-5" aria-hidden="true" />
        </span>
        <h1 className="mt-4 font-display text-[1.5rem] text-heading">We could not load this page</h1>
        <p className="mt-3 text-[14.5px] text-muted-foreground">{detail}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button onClick={reset}>Try again</Button>
          <Link href={homeHref} className={cn(buttonVariants({ variant: "outline" }))}>
            {homeLabel}
          </Link>
        </div>
        {eventId ? (
          <p className="mt-6 truncate font-mono text-xs text-muted-foreground" title={eventId}>
            Reference: {eventId}
          </p>
        ) : null}
      </div>
    </div>
  );
}
