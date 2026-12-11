import { collections } from "@/lib/db/collections";
import { publicObjectUrl } from "@/lib/storage";

/**
 * The face of the certificate — the logo the office uploads, the line above the
 * holder's name, and up to three signatories with their signatures. It lives in
 * the `settings` collection under its own key, the same way the programme
 * block does, so one whole-document write and one audit row covers a save.
 *
 * Keys are stored, URLs are derived. The key is what lets a deploy move from the
 * local disk driver or our own serving route to the R2 CDN without the
 * certificate data being rewritten, and it is what lets the save action reclaim
 * an image the office replaced.
 */

export const CERTIFICATE_DESIGN_KEY = "certificate:design";

export type CertificateSignatory = {
  name: string;
  title: string;
  /** `brand/…` key in the public bucket, or null for a signature not uploaded. */
  signatureKey: string | null;
};

export type CertificateDesign = {
  title: string;
  certifies: string;
  logoKey: string | null;
  signatories: CertificateSignatory[];
};

export const DESIGN_FALLBACK: CertificateDesign = {
  title: "Certificate of Completion",
  certifies: "This certifies that",
  logoKey: null,
  signatories: [],
};

export async function certificateDesign(): Promise<CertificateDesign> {
  const { settings } = await collections();
  const doc = await settings.findOne({ key: CERTIFICATE_DESIGN_KEY });
  const value = (doc?.value ?? {}) as Partial<CertificateDesign>;
  return {
    title: value.title ?? DESIGN_FALLBACK.title,
    certifies: value.certifies ?? DESIGN_FALLBACK.certifies,
    logoKey: value.logoKey ?? null,
    // Older or hand-edited documents may carry rows without a title; keep the
    // shape the form expects rather than letting `undefined` reach a component.
    signatories: (Array.isArray(value.signatories) ? value.signatories : [])
      .filter((row) => row && typeof row.name === "string")
      .slice(0, 3)
      .map((row) => ({
        name: row.name,
        title: row.title ?? "",
        signatureKey: row.signatureKey ?? null,
      })),
  };
}

export async function writeCertificateDesign(value: CertificateDesign): Promise<CertificateDesign> {
  const { settings } = await collections();
  const now = new Date();
  await settings.updateOne(
    { key: CERTIFICATE_DESIGN_KEY },
    { $set: { key: CERTIFICATE_DESIGN_KEY, value, updatedAt: now } },
    { upsert: true },
  );
  return value;
}

/**
 * What the renderer needs: the same design with every key turned into a URL a
 * browser can fetch. Kept separate from `certificateDesign()` so the admin form
 * edits keys, and the document — server or client — speaks URLs.
 */
export type CertificateDesignView = {
  title: string;
  certifies: string;
  logoUrl: string | null;
  signatories: Array<{ name: string; title: string; signatureUrl: string | null }>;
};

export function designView(design: CertificateDesign): CertificateDesignView {
  return {
    title: design.title,
    certifies: design.certifies,
    logoUrl: design.logoKey ? publicObjectUrl(design.logoKey) || null : null,
    signatories: design.signatories.map((row) => ({
      name: row.name,
      title: row.title,
      signatureUrl: row.signatureKey ? publicObjectUrl(row.signatureKey) || null : null,
    })),
  };
}

export async function certificateDesignView(): Promise<CertificateDesignView> {
  return designView(await certificateDesign());
}

/** Every key the design currently points at — used by the save action to reclaim replaced images. */
export function designKeys(design: CertificateDesign): string[] {
  return [
    ...(design.logoKey ? [design.logoKey] : []),
    ...design.signatories.flatMap((row) => (row.signatureKey ? [row.signatureKey] : [])),
  ];
}
