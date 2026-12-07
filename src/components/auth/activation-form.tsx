"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Eye, EyeOff, GraduationCap, LoaderCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { FieldError, Input, Label } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { describeThrownError } from "@/lib/auth-error";
import { completeActivationAction } from "@/lib/actions/activation";
import { ERROR_DURATION } from "@/lib/toast";
import { z } from "zod";

const schema = z
  .object({
    password: z.string().min(10, "Use at least 10 characters.").max(200),
    confirm: z.string().min(1),
  })
  .refine((value) => value.password === value.confirm, {
    message: "The two passwords do not match.",
    path: ["confirm"],
  });

type Values = z.infer<typeof schema>;

/**
 * The account is created here, in the browser, through Better Auth — that is what
 * gets the session cookie set correctly. The server action afterwards only links
 * the new user to the admission, so a failed link leaves a working account rather
 * than a half-created student.
 */
export function ActivationForm({
  token,
  name,
  email,
  regId,
  expiresOn,
}: {
  token: string;
  name: string;
  email: string;
  regId: string;
  expiresOn: string;
}) {
  const router = useRouter();
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { password: "", confirm: "" },
  });

  const password = watch("password") ?? "";
  const checks = [
    { label: "At least 10 characters", ok: password.length >= 10 },
    { label: "Not all numbers", ok: /\D/.test(password) },
    { label: "A capital and a lowercase letter", ok: /[a-z]/.test(password) && /[A-Z]/.test(password) },
  ];

  async function onSubmit(values: Values) {
    setBusy(true);
    try {
      const { error } = await authClient.signUp.email({
        name,
        email,
        password: values.password,
        callbackURL: "/portal",
      });
      if (error) {
        toast.error(
          error.code === "USER_ALREADY_EXISTS"
            ? "An account already exists for this address. Sign in, then check your portal."
            : describeThrownError(error),
          { duration: ERROR_DURATION },
        );
        return;
      }
      const linked = await completeActivationAction({ token });
      if (linked?.data && !linked.data.ok) {
        toast.warning("Your password is set, but we could not attach your student record. Sign in and contact the admissions desk.", {
          duration: ERROR_DURATION,
        });
        router.replace("/sign-in");
        return;
      }
      toast.success(`Welcome to the School, ${name.split(" ")[0]}.`);
      router.replace("/portal");
      router.refresh();
    } catch (cause) {
      toast.error(describeThrownError(cause), { duration: ERROR_DURATION });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="rounded-[24px] border border-border bg-surface p-6 shadow-panel">
      <p className="eyebrow">Cohort placement confirmed</p>
      <h1 className="mt-1.5 text-[1.5rem] leading-tight">Choose the password for your portal</h1>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
        Your admission is already recorded — this link only sets up the account that reaches it. We
        never send a password by email.
      </p>

      <div className="mt-4 flex items-start gap-3 rounded-2xl border border-border bg-surface-2 p-3.5">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-strong">
          <GraduationCap className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-heading">{name}</p>
          <p className="truncate text-[12px] text-muted-foreground">{email}</p>
          <p className="mt-1 truncate text-[12px] font-semibold tracking-[0.04em] text-heading">
            Registration {regId}
          </p>
        </div>
      </div>

      <div className="mt-4">
        <Label htmlFor="password">New password</Label>
        <div className="relative mt-1.5">
          <Input
            id="password"
            type={reveal ? "text" : "password"}
            autoComplete="new-password"
            className="pr-11"
            {...register("password")}
          />
          <button
            type="button"
            onClick={() => setReveal((v) => !v)}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground transition-colors hover:text-heading"
            aria-label={reveal ? "Hide the password" : "Show the password"}
          >
            {reveal ? <EyeOff className="h-4 w-4" strokeWidth={1.9} /> : <Eye className="h-4 w-4" strokeWidth={1.9} />}
          </button>
        </div>
        <FieldError>{errors.password?.message}</FieldError>
        <ul className="mt-2 space-y-1">
          {checks.map((item) => (
            <li
              key={item.label}
              className={`flex items-center gap-1.5 text-[11.5px] ${item.ok ? "text-success" : "text-muted-foreground"}`}
            >
              <span
                className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                  item.ok ? "bg-success-soft" : "bg-surface-2 border border-border"
                }`}
                aria-hidden="true"
              >
                {item.ok ? <Check className="h-3 w-3" strokeWidth={2.6} /> : null}
              </span>
              {item.label}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4">
        <Label htmlFor="confirm">Repeat it</Label>
        <Input id="confirm" type={reveal ? "text" : "password"} autoComplete="new-password" className="mt-1.5" {...register("confirm")} />
        <FieldError>{errors.confirm?.message}</FieldError>
      </div>

      <button
        type="submit"
        disabled={busy}
        className="press mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast disabled:opacity-60"
      >
        {busy ? (
          <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
        ) : (
          <ShieldCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        )}
        {busy ? "Setting up…" : "Create my account"}
      </button>
      <p className="mt-2.5 text-center text-[11.5px] text-muted-foreground">
        This link expires {expiresOn} and works once.
      </p>
    </form>
  );
}
