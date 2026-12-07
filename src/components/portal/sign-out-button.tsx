"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { ERROR_DURATION } from "@/lib/toast";

export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function signOut() {
    start(async () => {
      const { error } = await authClient.signOut();
      if (error) {
        toast.error(error.message ?? "We couldn’t sign you out. Try again.", {
          duration: ERROR_DURATION,
        });
        return;
      }
      toast.success("Signed out.");
      router.replace("/sign-in");
      router.refresh();
    });
  }

  return (
    <span className="relative">
      <button
        type="button"
        onClick={signOut}
        disabled={pending}
        aria-label="Sign out"
        title="Sign out"
        className={
          className ??
          "inline-flex h-9 w-9 items-center justify-center rounded-xl border border-transparent text-muted-foreground transition-colors hover:border-border hover:text-danger disabled:opacity-60"
        }
      >
        <LogOut className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
      </button>
    </span>
  );
}
