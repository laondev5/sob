import type { Metadata } from "next";
import { SignInForm } from "@/components/auth/sign-in-form";
import { safeCallbackUrl } from "@/lib/validation/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl) ?? "/portal";

  return (
    <>
      <h1 className="text-[1.75rem] leading-tight">Welcome back</h1>
      <p className="mt-1.5 text-[13px] text-muted-foreground">
        Sign in to your student portal to see classes, assignments and results.
      </p>
      <div className="mt-6">
        <SignInForm callbackUrl={callbackUrl} />
      </div>
    </>
  );
}
