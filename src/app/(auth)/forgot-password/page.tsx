import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Reset your password",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-[1.75rem] leading-tight">Forgotten your password?</h1>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
        Tell us the address on your account and we will email you a link to choose a new password. Your
        records, results and attendance are untouched by this.
      </p>
      <div className="mt-6">
        <ForgotPasswordForm />
      </div>
    </>
  );
}
