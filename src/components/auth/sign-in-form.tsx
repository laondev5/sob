"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, Mail } from "lucide-react";
import { toast } from "sonner";
import { FieldError, Input, Label } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { describeSignInError, describeThrownError } from "@/lib/auth-error";
import { ERROR_DURATION } from "@/lib/toast";
import { signInSchema } from "@/lib/validation/auth";
import type { z } from "zod";

type FormValues = z.infer<typeof signInSchema>;

export function SignInForm({
  callbackUrl,
  staff = false,
}: {
  callbackUrl: string;
  /** Hides the admission-activation note, which only students need. */
  staff?: boolean;
}) {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [linkPending, setLinkPending] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "", rememberMe: true },
  });

  async function onSubmit(values: FormValues) {
    clearErrors("email");
    try {
      const { data, error } = await authClient.signIn.email({
        email: values.email,
        password: values.password,
        rememberMe: values.rememberMe ?? true,
        callbackURL: callbackUrl,
      });
      if (error) {
        toast.error(describeSignInError(error, values.email), { duration: ERROR_DURATION });
        if (error.code === "INVALID_EMAIL_OR_PASSWORD" || error.code === "INVALID_EMAIL") {
          setError("email", {
            message: "Read this address back character by character — a single wrong letter blocks sign-in.",
          });
        }
        return;
      }
      toast.success(`Welcome back, ${data?.user?.name?.split(" ")[0] ?? "there"}.`);
    } catch (cause) {
      toast.error(describeThrownError(cause), { duration: ERROR_DURATION });
      return;
    }
    router.replace(callbackUrl);
    router.refresh();
  }

  async function sendMagicLink() {
    const email = getValues("email")?.trim();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setError("email", { message: "Enter your email address first, then request a link." });
      return;
    }
    clearErrors("email");
    setLinkPending(true);
    try {
      const { error } = await authClient.signIn.magicLink({ email, callbackURL: callbackUrl });
      setLinkPending(false);
      if (error) {
        toast.error(describeSignInError(error, email), { duration: ERROR_DURATION });
        return;
      }
      toast.success(`A sign-in link is on its way to ${email}. It expires in 15 minutes.`, {
        duration: 8_000,
      });
    } catch (cause) {
      setLinkPending(false);
      toast.error(describeThrownError(cause), { duration: ERROR_DURATION });
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>

      <div>
        <Label htmlFor="email">Email address</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "email-error" : undefined}
          {...register("email")}
        />
        <FieldError>{errors.email?.message}</FieldError>
      </div>

      <div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="password">Password</Label>
          <span className="mb-1.5 text-[11.5px] text-muted-foreground">
            Forgot it?{" "}
            <Link href="/forgot-password" className="font-semibold text-accent-strong underline underline-offset-2">
              Reset your password
            </Link>{" "}
            or use a{" "}
            <button type="button" onClick={sendMagicLink} className="font-semibold text-accent-strong underline underline-offset-2">
              sign-in link
            </button>
          </span>
        </div>
        <div className="relative">
          <Input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Your password"
            className="pr-12"
            aria-invalid={errors.password ? true : undefined}
            {...register("password")}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-heading"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <FieldError>{errors.password?.message}</FieldError>
      </div>

      <label className="flex items-center gap-2.5 text-[13px] text-heading">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-border accent-[var(--accent)]"
          {...register("rememberMe")}
        />
        Keep me signed in on this device
      </label>

      <button
        type="submit"
        disabled={isSubmitting}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-[14.5px] font-semibold text-primary-contrast transition-colors hover:bg-primary-hover disabled:opacity-60"
      >
        {isSubmitting ? "Signing in…" : "Sign in"}
        {!isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
      </button>

      <div className="flex items-center gap-3 text-[11.5px] text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>

      <button
        type="button"
        onClick={sendMagicLink}
        disabled={linkPending}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface text-[14px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-60"
      >
        <Mail className="h-4 w-4" aria-hidden="true" />
        {linkPending ? "Sending link…" : "Email me a sign-in link"}
      </button>

      {staff ? null : (
        <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-[12px] text-muted-foreground">
          Admitted but haven’t set a password yet?{" "}
          <Link href="/activate" className="font-semibold text-heading underline underline-offset-2">
            Activate your account
          </Link>
          .
        </p>
      )}

      <p className="text-center text-[12px] text-muted-foreground">
        <Link href="/" className="text-heading hover:underline">
          ← Back to the public site
        </Link>
      </p>
    </form>
  );
}
