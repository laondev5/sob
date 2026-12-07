"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { FieldError, Input, Label } from "@/components/ui/input";
import { PasswordChecks } from "@/components/auth/password-checks";
import { authClient } from "@/lib/auth-client";
import { describePasswordError, describeThrownError } from "@/lib/auth-error";
import { ERROR_DURATION } from "@/lib/toast";
import { resetPasswordSchema, type ResetPasswordValues } from "@/lib/validation/auth";

/**
 * The token arrives in the URL from the email and never leaves this component: it is
 * posted straight back to Better Auth. Nothing here reads the account or the student
 * row, so a valid token changes a password and nothing else.
 */
export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token, password: "", confirm: "" },
  });

  async function onSubmit(values: ResetPasswordValues) {
    setBusy(true);
    try {
      const { error } = await authClient.resetPassword({ newPassword: values.password, token });
      if (error) {
        toast.error(describePasswordError(error, "reset"), { duration: ERROR_DURATION });
        return;
      }
      toast.success("Your password is set. Sign in with it now.", { duration: 8_000 });
      router.replace("/sign-in?reset=1");
    } catch (cause) {
      toast.error(describeThrownError(cause, "resetting your password"), { duration: ERROR_DURATION });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div>
        <Label htmlFor="password">New password</Label>
        <div className="relative">
          <Input
            id="password"
            type={reveal ? "text" : "password"}
            autoComplete="new-password"
            className="pr-11"
            aria-invalid={errors.password ? true : undefined}
            {...register("password")}
          />
          <button
            type="button"
            onClick={() => setReveal((prev) => !prev)}
            aria-label={reveal ? "Hide the password" : "Show the password"}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-heading"
          >
            {reveal ? <EyeOff className="h-4 w-4" strokeWidth={1.9} /> : <Eye className="h-4 w-4" strokeWidth={1.9} />}
          </button>
        </div>
        <FieldError>{errors.password?.message}</FieldError>
        <PasswordChecks password={watch("password") ?? ""} />
      </div>

      <div>
        <Label htmlFor="confirm">Repeat it</Label>
        <Input
          id="confirm"
          type={reveal ? "text" : "password"}
          autoComplete="new-password"
          aria-invalid={errors.confirm ? true : undefined}
          {...register("confirm")}
        />
        <FieldError>{errors.confirm?.message}</FieldError>
      </div>

      <button
        type="submit"
        disabled={busy}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[14.5px] font-semibold text-primary-contrast transition-colors hover:bg-primary-hover disabled:opacity-60"
      >
        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        {busy ? "Saving…" : "Set my new password"}
      </button>

      <p className="text-[12px] leading-relaxed text-muted-foreground">
        Signing out of the other devices happens as soon as this saves, so if the link reached someone
        else, they lose access at the same moment.
      </p>

      <p className="text-center text-[12px] text-muted-foreground">
        <Link href="/sign-in" className="font-semibold text-heading hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
