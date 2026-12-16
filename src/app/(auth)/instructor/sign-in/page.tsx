import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "@/components/auth/sign-in-form";
import { safeCallbackUrl } from "@/lib/validation/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Instructor sign-in" };

/**
 * The instructor workspace's own door. Same form and endpoint as the student
 * page; what differs is the default destination (/instructor) and the copy.
 * Kept under (auth) so the (instructor) layout guard cannot bounce the page it
 * is meant to render.
 */
export default async function InstructorSignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl) ?? "/instructor";

  return (
    <>
      <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
        Instructor workspace
      </p>
      <h1 className="mt-2 text-[1.75rem] leading-tight">Instructor sign-in</h1>
      <p className="mt-1.5 text-[13px] text-muted-foreground">
        Your courses, materials, class calendar and Google Meet link. Programme staff can also sign
        in here — or use the admin sign-in to review everything first.
      </p>

      <div className="mt-6">
        <SignInForm callbackUrl={callbackUrl} staff />
      </div>

      <p className="mt-5 text-center text-[12px] text-muted-foreground">
        Looking for your classes and results?{" "}
        <Link href="/sign-in" className="font-semibold text-heading underline underline-offset-2">
          Student sign-in
        </Link>
        {" · "}
        <Link href="/admin/sign-in" className="font-semibold text-heading underline underline-offset-2">
          Staff sign-in
        </Link>
      </p>
    </>
  );
}
