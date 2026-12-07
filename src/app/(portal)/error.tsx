"use client";

import { RouteError } from "@/components/route-error";

export default function PortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteError
      error={error}
      reset={reset}
      homeHref="/portal"
      homeLabel="Back to my dashboard"
      detail="Your work is saved as you type, so reload before re-entering anything. If it keeps happening, quote the reference below to the office."
    />
  );
}
