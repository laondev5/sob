"use client";

import { RouteError } from "@/components/route-error";

export default function AdminError({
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
      homeHref="/admin"
      homeLabel="Back to the overview"
      detail="The write may have completed before the page failed. Check the audit log before repeating it, and quote the reference below when reporting it."
    />
  );
}
