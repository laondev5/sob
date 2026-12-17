"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, KeyRound, LoaderCircle } from "lucide-react";
import { FieldError, Input, Label } from "@/components/ui/input";
import { instructorSetPasswordAction } from "@/lib/actions/instructors";
import { reportAction } from "@/lib/toast";

export function SetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);

    const newErrors: Record<string, string> = {};
    if (password.length < 10) newErrors.password = "Use at least 10 characters.";
    if (password !== confirm) newErrors.confirm = "The passwords do not match.";
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setErrors({});
    setPending(true);
    const envelope = await instructorSetPasswordAction({ token, password }).catch(() => null);
    const ok = await reportAction(
      Promise.resolve(envelope),
      "Your password is set. You can now sign in.",
    );
    setPending(false);

    if (!ok) {
      if (envelope?.data && !envelope.data.ok) {
        setServerError(envelope.data.message);
      } else {
        setServerError("The password could not be saved. Check your connection and try again.");
      }
      return;
    }

    router.push("/instructor/sign-in?password-set=1");
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-[24px] border border-border bg-surface p-6 shadow-panel">
      <div>
        <Label htmlFor="password">New password</Label>
        <div className="relative">
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 10 characters"
            maxLength={200}
            autoComplete="new-password"
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:text-heading"
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            )}
          </button>
        </div>
        <FieldError>{errors.password}</FieldError>
      </div>

      <div>
        <Label htmlFor="confirm">Confirm password</Label>
        <Input
          id="confirm"
          type={showPassword ? "text" : "password"}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          placeholder="Type it again"
          maxLength={200}
          autoComplete="new-password"
        />
        <FieldError>{errors.confirm}</FieldError>
      </div>

      {serverError ? (
        <div className="rounded-xl bg-danger-soft px-3 py-2.5 text-[12.5px] text-danger">{serverError}</div>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="press inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-55"
      >
        {pending ? (
          <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
        ) : (
          <KeyRound className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        )}
        {pending ? "Setting password…" : "Set password"}
      </button>
    </form>
  );
}
