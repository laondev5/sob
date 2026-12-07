"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, MailWarning, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { FieldError, Input, Label } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { describePasswordError, describeThrownError } from "@/lib/auth-error";
import { ERROR_DURATION } from "@/lib/toast";
import { forgotPasswordSchema, RESET_TOKEN_TTL_SECONDS } from "@/lib/validation/auth";

/**
 * The answer is deliberately the same sentence whether or not the address has an
 * account. Better Auth returns a success body for an unknown user precisely so this
 * screen cannot be used as a directory of who is enrolled, and the copy here is
 * written around that rather than against it.
 */
export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    getValues,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<{ email: string }>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: { email: string }) {
    clearErrors("email");
    try {
      const { error } = await authClient.requestPasswordReset({ email: values.email });
      if (error) {
        const message = describePasswordError(error, "request");
        toast.error(message, { duration: ERROR_DURATION });
        if (error.code === "INVALID_EMAIL") setError("email", { message });
        return;
      }
      setSentTo(values.email);
    } catch (cause) {
      toast.error(describeThrownError(cause, "sending the link"), { duration: ERROR_DURATION });
    }
  }

  if (sentTo) {
    return (
      <div className="rounded-[24px] border border-border bg-surface p-6 shadow-panel">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-success-soft text-success">
          <ShieldCheck className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        </span>
        <h2 className="mt-3 text-[1.35rem] leading-tight">Check {sentTo}</h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          If that address has an account, a link to choose a new password is on its way. It expires in
          one hour and works once. Nothing has changed yet — the new password is only set when you
          submit the form behind that link.
        </p>
        <p className="mt-2.5 text-[12px] leading-relaxed text-muted-foreground">
          Not there after a few minutes? Look in spam, read the address back character by character, and
          try again. If it still fails, the admissions desk can send a fresh activation link instead.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setSentTo(null);
              void handleSubmit(onSubmit)();
            }}
            className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-[13px] font-semibold text-heading transition-colors hover:border-accent"
          >
            <Send className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            Send it to {getValues("email") || sentTo} again
          </button>
          <Link
            href="/sign-in"
            className="inline-flex h-11 items-center gap-2 px-1 text-[13px] font-semibold text-heading hover:underline"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div>
        <Label htmlFor="email">Email address on your account</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "email-error" : undefined}
          {...register("email")}
        />
        <FieldError>{errors.email?.message}</FieldError>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[14.5px] font-semibold text-primary-contrast transition-colors hover:bg-primary-hover disabled:opacity-60"
      >
        <MailWarning className="h-4 w-4" aria-hidden="true" />
        {isSubmitting ? "Sending…" : "Email me a reset link"}
      </button>

      <p className="text-[12px] leading-relaxed text-muted-foreground">
        The link is good for {Math.round(RESET_TOKEN_TTL_SECONDS / 3600)} hour and can be used once. We
        never send a password by email — you choose a new one on the next screen.
      </p>

      <p className="text-center text-[12px] text-muted-foreground">
        Remembered it?{" "}
        <Link href="/sign-in" className="font-semibold text-heading hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
