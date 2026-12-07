"use client";

import { Printer } from "lucide-react";

/**
 * The certificate is a document people hand to an employer, and the browser's own
 * Save-as-PDF is the only renderer here — there is no PDF service in the stack, so
 * the page is built to print cleanly instead of exporting.
 */
export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
    >
      <Printer className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
      {label}
    </button>
  );
}
