import Link from "next/link";
import type { Metadata } from "next";
import { MailWarning, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/brand";
import { CertificateDocument } from "@/components/certificates/certificate-document";
import { PrintButton } from "@/components/public/print-button";
import { programmeSetting } from "@/lib/services/programme";
import { certificateDesignView } from "@/lib/services/certificate-design";
import { verifyCertificate } from "@/lib/services/certificates";
import { formatWat } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * The document behind every "Open the certificate" link in the portal, the admin
 * register and the verification form. The token in the URL is the whole credential,
 * so this page is public — and shows only what is printed on the face of the
 * certificate, never a mark, a grade breakdown or a contact address.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const result = await verifyCertificate({ token });
  return {
    title: result.valid ? `Certificate ${result.serial}` : "Certificate not found",
    // A bearer link must not be crawled: an index would turn it into a directory.
    robots: { index: false, follow: false },
  };
}

export default async function CertificatePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [result, settings, design] = await Promise.all([
    verifyCertificate({ token }),
    programmeSetting(),
    certificateDesignView(),
  ]);

  if (!result.valid) {
    return (
      <div className="wrap py-10 lg:py-16">
        <div className="mx-auto max-w-[52ch] rounded-[24px] border border-border bg-surface p-6 text-center shadow-panel sm:p-8">
          <BrandMark size={56} className="mx-auto" />
          <h1 className="display-2 mt-4">
            {result.reason === "revoked"
              ? "This certificate was withdrawn"
              : "We cannot confirm this certificate"}
          </h1>
          <p className="mt-3 text-[13.5px] leading-relaxed text-fg">
            {result.reason === "revoked"
              ? "The programme office has withdrawn this document, so it no longer evidences an award."
              : "Nothing on our register matches the address you opened. That is usually a link retyped by hand — the serial can be checked on the verification page instead."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Link
              href="/verify"
              className="press inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[13.5px] font-semibold text-accent-contrast no-underline"
            >
              Check a serial number
              <ShieldCheck className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
            </Link>
            <a
              href={`mailto:${settings.contactEmail}`}
              className="press inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
            >
              <MailWarning className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              Ask the office
            </a>
          </div>
        </div>
      </div>
    );
  }

  const issued = formatWat(result.issuedAt, { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="wrap py-8 lg:py-12">
      <p className="eyebrow eyebrow-line">Certificate of completion</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[62ch] text-[13px] text-muted-foreground">
          Issued by {settings.name} · Serial {result.serial}
        </p>
        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <Link
            href="/verify"
            className="press inline-flex h-11 items-center rounded-xl border border-border px-4 text-[13.5px] font-semibold text-heading transition-colors hover:border-accent"
          >
            Verify another
          </Link>
          <PrintButton />
        </div>
      </div>

      {/* One component draws the certificate here, in the admin's preview and on
          the per-certificate edit screen — plain text in nested boxes rather
          than a rendered image, so it selects, prints, and a long name wraps
          instead of clipping at 200% zoom. */}
      <div className="mt-5">
        <CertificateDocument
          design={design}
          holderName={result.holderName}
          programme={result.programme}
          cohortName={result.cohortName}
          serial={result.serial}
          award={result.award}
          issuedAtLabel={issued}
          awardedBy={settings.name}
        />
      </div>

      <div className="mx-auto mt-5 flex max-w-[52rem] flex-wrap items-start gap-3 rounded-2xl border border-border bg-surface-2 px-4 py-3.5 text-[12px] leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={1.9} aria-hidden="true" />
        <p className="min-w-0">
          This page proves the school issued the serial to this person on this date, and that the
          document has not been withdrawn. It does not disclose marks, attendance or contact details —
          an employer who needs those asks the graduate. If anything on the face of the certificate
          looks wrong, write to{" "}
          <a
            href={`mailto:${settings.contactEmail}`}
            className="font-semibold text-accent-strong underline underline-offset-4"
          >
            {settings.contactEmail}
          </a>
          .
        </p>
      </div>
    </div>
  );
}
