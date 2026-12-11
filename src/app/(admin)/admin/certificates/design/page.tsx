import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CertificateDesignForm } from "@/components/admin/certificate-design-form";
import { requireStaff } from "@/lib/session";
import { certificateDesign, designView } from "@/lib/services/certificate-design";
import { programmeSetting } from "@/lib/services/programme";

export const dynamic = "force-dynamic";
export const metadata = { title: "Certificate design" };

/**
 * The office's certificate face: the logo, the wording, and up to three
 * signatories with scanned signatures. It is a settings document, not a
 * template per award — one programme, one document. The form saves it whole and
 * the preview beside it renders the actual public component with sample data.
 */
export default async function AdminCertificateDesignPage() {
  await requireStaff();
  const [design, settings] = await Promise.all([certificateDesign(), programmeSetting()]);
  const view = designView(design);

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/admin/certificates"
          className="press inline-flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground no-underline transition-colors hover:text-heading"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          Certificates
        </Link>
        <h1 className="display-3 mt-2">Certificate design</h1>
        <p className="mt-1 max-w-[68ch] text-[13px] leading-relaxed text-muted-foreground">
          What every issued certificate prints. The serial, the holder, the cohort and the date come
          from each record; everything here is the shared face, including the signatories whose
          signatures an employer sees on the public verification page.
        </p>
      </div>

      <CertificateDesignForm
        design={{
          title: design.title,
          certifies: design.certifies,
          logoKey: design.logoKey,
          logoUrl: view.logoUrl,
          signatories: design.signatories.map((row, index) => ({
            name: row.name,
            title: row.title,
            signatureKey: row.signatureKey,
            signatureUrl: view.signatories[index]?.signatureUrl ?? null,
          })),
        }}
        sample={{
          holderName: "Adaobi N. Okonkwo",
          programme: "School of Biodiversity · Nine-Month Certificate Programme",
          cohortName: "Cohort C2027",
          serial: "SOB/CERT/2027/0001",
          award: "Distinction",
          issuedAtLabel: "1 February 2027",
          awardedBy: settings.name,
        }}
      />
    </div>
  );
}
