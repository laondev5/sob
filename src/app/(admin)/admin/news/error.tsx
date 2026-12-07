"use client";

import { TriangleExclamationPoint } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Error state for the whole news CMS section (list, new, edit). A failed read is
 * almost always a database hiccup, and nothing typed is lost: the editor keeps
 * its draft in the browser tab until a save lands.
 */
export default function NewsSectionError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-border bg-surface p-8 text-center shadow-panel">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-warning-soft text-warning">
        <TriangleExclamationPoint className="h-5 w-5" aria-hidden="true" />
      </span>
      <h1 className="mt-4 font-display text-[1.4rem] text-heading">The newsroom did not load</h1>
      <p className="mx-auto mt-3 max-w-[46ch] break-words text-[13.5px] leading-relaxed text-muted-foreground">
        This is usually a brief database hiccup. Nothing you have written is lost — an unsaved story
        stays in this browser tab. Try again, and if it keeps failing tell the programme office.
      </p>
      <Button className="mt-6" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
