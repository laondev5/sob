"use client";

import * as Sentry from "@sentry/nextjs";
import { Montserrat, Poppins } from "next/font/google";
import { useEffect, useState } from "react";
import Link from "next/link";
import { TriangleExclamationPoint } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { BrandPlate } from "@/components/brand";
import { cn } from "@/lib/utils";
import "./globals.css";

const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", display: "swap" });
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

/**
 * Replaces the whole document when the root layout itself fails, which is the
 * only crash the `error.tsx` boundaries cannot catch. It renders outside
 * `app/layout.tsx`, so it has to carry its own fonts and its own stylesheet or
 * it prints as unstyled serif on white.
 *
 * The reference code is the Sentry event id: without it, a student can describe
 * a crash but nobody can find it.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const [eventId, setEventId] = useState<string | null>(null);

  useEffect(() => {
    setEventId(Sentry.captureException(error));
  }, [error]);

  return (
    <html lang="en" className={`${montserrat.variable} ${poppins.variable}`}>
      <body className="min-h-dvh antialiased">
        <main className="wrap section">
          <div className="mx-auto max-w-lg rounded-3xl border border-border bg-surface p-8 text-center shadow-panel">
            <BrandPlate size={48} className="mx-auto" />
            <span className="mx-auto mt-6 grid h-12 w-12 place-items-center rounded-2xl bg-warning-soft text-warning">
              <TriangleExclamationPoint className="h-5 w-5" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-display text-[1.5rem] text-heading">Something broke at the page level</h1>
            <p className="mt-3 text-[14.5px] text-muted-foreground">
              Nothing you have written is lost — application drafts and exam answers are saved as you type. Reload,
              and try again.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                className={cn(buttonVariants())}
                onClick={() => window.location.reload()}
              >
                Reload the page
              </button>
              <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>
                Back to the programme page
              </Link>
            </div>
            {eventId ? (
              <p className="mt-6 truncate font-mono text-xs text-muted-foreground" title={eventId}>
                Reference: {eventId}
              </p>
            ) : null}
          </div>
        </main>
      </body>
    </html>
  );
}
