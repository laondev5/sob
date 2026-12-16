"use client";

import { RouteError } from "@/components/route-error";

export default function InstructorError({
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
      homeHref="/instructor"
      homeLabel="Back to the overview"
      detail="The write may have completed before the page failed. Reload the page before repeating it, and quote the reference below when reporting it."
    />
  );
}
