"use client";

import { RouteError } from "@/components/route-error";

export default function AuthError({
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
      homeHref="/sign-in"
      homeLabel="Back to sign in"
      detail="Your account is untouched — this is the page failing to load, not a problem with your details. Try again."
    />
  );
}
