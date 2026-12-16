"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Eye, EyeOff, KeyRound, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { FieldError, Input, Label } from "@/components/ui/input";
import { PasswordChecks } from "@/components/auth/password-checks";
import { passwordChangedAction } from "@/lib/actions/account";
import { authClient } from "@/lib/auth-client";
import { describePasswordError, describeThrownError } from "@/lib/auth-error";
import { ERROR_DURATION } from "@/lib/toast";
import { changePasswordSchema, type ChangePasswordValues } from "@/lib/validation/auth";

/**
 * Deliberately calls Better Auth from the browser rather than through a server
 * action: `changePassword` can hand back a replacement session cookie when other
 * sessions are revoked, and a cookie set inside a server action never reaches the
 * person whose browser asked for it. The endpoint requires a live session and the
 * current password, and `sensitiveSessionMiddleware` refuses it without one.
 */
export function ChangePasswordForm({
  compact = false,
  initial = false,
}: {
  compact?: boolean;
  /** First-login prompt: clears the temporary-password flag and leaves the blocking screen. */
  initial?: boolean;
}) {
  const router = useRouter();
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", password: "", confirm: "", signOutEverywhere: true },
  });

  async function onSubmit(values: ChangePasswordValues) {
    setBusy(true);
    try {
      const { error } = await authClient.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.password,
        revokeOtherSessions: values.signOutEverywhere ?? true,
      });
      if (error) {
        toast.error(describePasswordError(error, "change"), { duration: ERROR_DURATION });
        return;
      }
      reset({ currentPassword: "", password: "", confirm: "", signOutEverywhere: values.signOutEverywhere });
      setDone(true);
      if (initial) {
        const envelope = await passwordChangedAction({}).catch(() => null);
        if (envelope?.data?.ok) {
          toast.success("Password changed. Opening your workspace…", { duration: 6_000 });
          router.refresh();
        } else {
          toast.error(
            "Your password changed, but we could not clear the first-login prompt. Reload the page.",
            { duration: ERROR_DURATION },
          );
        }
        return;
      }
      toast.success(
        values.signOutEverywhere
          ? "Password changed. Your other devices are signed out."
          : "Password changed on this device.",
        { duration: 8_000 },
      );
    } catch (cause) {
      toast.error(describeThrownError(cause, "changing your password"), { duration: ERROR_DURATION });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={compact ? "space-y-3.5" : "space-y-4"} noValidate>
      <div>
        <Label htmlFor="currentPassword">Current password</Label>
        <Input
          id="currentPassword"
          type={reveal ? "text" : "password"}
          autoComplete="current-password"
          className="mt-1.5"
          aria-invalid={errors.currentPassword ? true : undefined}
          {...register("currentPassword")}
        />
        <FieldError>{errors.currentPassword?.message}</FieldError>
      </div>

      <div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="newPassword">New password</Label>
          <button
            type="button"
            onClick={() => setReveal((prev) => !prev)}
            className="mb-1 inline-flex items-center gap-1 text-[11.5px] font-semibold text-muted-foreground transition-colors hover:text-heading"
          >
            {reveal ? <EyeOff className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />}
            {reveal ? "Hide" : "Show"}
          </button>
        </div>
        <Input
          id="newPassword"
          type={reveal ? "text" : "password"}
          autoComplete="new-password"
          aria-invalid={errors.password ? true : undefined}
          {...register("password")}
        />
        <FieldError>{errors.password?.message}</FieldError>
        <PasswordChecks password={watch("password") ?? ""} />
      </div>

      <div>
        <Label htmlFor="confirm">Repeat the new password</Label>
        <Input
          id="confirm"
          type={reveal ? "text" : "password"}
          autoComplete="new-password"
          className="mt-1.5"
          aria-invalid={errors.confirm ? true : undefined}
          {...register("confirm")}
        />
        <FieldError>{errors.confirm?.message}</FieldError>
      </div>

      <label className="flex items-start gap-2.5 text-[12.5px] leading-snug text-heading">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-[var(--accent)]"
          {...register("signOutEverywhere")}
        />
        <span>
          Sign out my other devices too
          <span className="mt-0.5 block text-[11.5px] text-muted-foreground">
            Leave this on if you no longer trust a phone, a shared laptop or a library computer.
          </span>
        </span>
      </label>

      <button
        type="submit"
        disabled={busy}
        className="press inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-60"
      >
        {busy ? (
          <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
        ) : done ? (
          <Check className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
        ) : (
          <KeyRound className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        )}
        {busy ? "Saving…" : done ? "Changed — set another?" : "Change my password"}
      </button>
    </form>
  );
}
