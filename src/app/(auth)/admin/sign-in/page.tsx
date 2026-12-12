import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "@/components/auth/sign-in-form";
import { safeCallbackUrl } from "@/lib/validation/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Staff sign-in" };

/**
 * The programme office's door. Same form, same endpoint and same guards as the
 * student page — what differs is the default destination and the copy, so staff
 * land on /admin instead of the portal. Kept at /admin/sign-in rather than under
 * the (admin) group so the layout guard cannot bounce the page it is meant to
 * render; the proxy exempts this one path from the sessionless redirect.
 */
export default async function StaffSignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl) ?? "/admin";

  return (
    <>
      <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
        Programme administration
      </p>
      <h1 className="mt-2 text-[1.75rem] leading-tight">Staff sign-in</h1>
      <p className="mt-1.5 text-[13px] text-muted-foreground">
        Applications, cohorts, results and certificates. A student account is sent to the portal
        instead — this page only saves you a wrong turn.
      </p>

      <div className="mt-6">
        <SignInForm callbackUrl={callbackUrl} staff />
      </div>

      <p className="mt-5 text-center text-[12px] text-muted-foreground">
        Looking for your classes and results?{" "}
        <Link href="/sign-in" className="font-semibold text-heading underline underline-offset-2">
          Student sign-in
        </Link>
      </p>
    </>
  );
}
