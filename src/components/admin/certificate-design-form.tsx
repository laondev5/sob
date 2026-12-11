"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, LoaderCircle, Plus, Save, Trash2, X } from "lucide-react";
import { FieldError, Input, Label } from "@/components/ui/input";
import {
  CertificateDocument,
  type CertificateDesignView,
  type CertificateDocumentProps,
} from "@/components/certificates/certificate-document";
import { saveCertificateDesignAction, uploadCertificateBrandAction } from "@/lib/actions/certificates";
import { reportAction } from "@/lib/toast";

/**
 * The face of the certificate, as a form. Each image is uploaded the moment it
 * is chosen — the same base64-to-server pattern the newsroom uses — and the
 * save is one whole-document write, so half a design never reaches the public
 * verification page. The preview beside it is the real document component,
 * rendered from the un-saved state.
 */

export type DesignSignatoryInput = {
  name: string;
  title: string;
  signatureKey: string | null;
  signatureUrl: string | null;
};

export type DesignValueInput = {
  title: string;
  certifies: string;
  logoKey: string | null;
  logoUrl: string | null;
  signatories: DesignSignatoryInput[];
};

const MAX_BYTES = 1_500_000;
const MIMES = ["image/png", "image/jpeg", "image/webp"] as const;

function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

function UploadButton({
  label,
  busy,
  onFile,
}: {
  label: string;
  busy: boolean;
  onFile: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  function change(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) onFile(file);
  }
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={MIMES.join(",")}
        className="sr-only"
        onChange={change}
        tabIndex={-1}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-60"
      >
        {busy ? (
          <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={2.2} aria-hidden="true" />
        ) : (
          <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
        )}
        {label}
      </button>
    </>
  );
}

export function CertificateDesignForm({
  design,
  sample,
}: {
  design: DesignValueInput;
  sample: Omit<CertificateDocumentProps, "design">;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(design.title);
  const [certifies, setCertifies] = useState(design.certifies);
  const [logo, setLogo] = useState<{ key: string; url: string } | null>(
    design.logoKey && design.logoUrl ? { key: design.logoKey, url: design.logoUrl } : null,
  );
  const [rows, setRows] = useState<DesignSignatoryInput[]>(design.signatories);
  const [uploading, setUploading] = useState<"logo" | number | null>(null);
  const [errors, setErrors] = useState<{ title?: string; certifies?: string; rows?: string; upload?: string }>({});
  const [pending, start] = useTransition();

  async function uploadImage(kind: "logo" | "signature", file: File): Promise<{ key: string; url: string } | null> {
    setErrors((old) => ({ ...old, upload: undefined }));
    if (!(MIMES as readonly string[]).includes(file.type)) {
      setErrors((old) => ({ ...old, upload: "Use a PNG, JPEG or WebP image." }));
      return null;
    }
    if (file.size > MAX_BYTES) {
      setErrors((old) => ({ ...old, upload: "That image is larger than 1.5 MB. Compress it and try again." }));
      return null;
    }

    let dataUrl: string;
    try {
      dataUrl = await readDataUrl(file);
    } catch {
      setErrors((old) => ({ ...old, upload: "The file could not be read. Choose it again." }));
      return null;
    }

    const envelope = await uploadCertificateBrandAction({
      kind,
      filename: file.name || "image.png",
      mime: file.type as (typeof MIMES)[number],
      bytes: file.size,
      dataUrl,
    }).catch(() => null);
    const result = envelope?.data;
    if (!result?.ok) {
      setErrors((old) => ({
        ...old,
        upload: result && !result.ok ? result.message : "The image could not be stored. Try again.",
      }));
      return null;
    }
    return { key: result.data.key, url: result.data.url };
  }

  async function chooseLogo(file: File) {
    setUploading("logo");
    const done = await uploadImage("logo", file);
    if (done) setLogo(done);
    setUploading(null);
  }

  async function chooseSignature(index: number, file: File) {
    setUploading(index);
    const done = await uploadImage("signature", file);
    if (done) {
      setRows((old) =>
        old.map((row, at) => (at === index ? { ...row, signatureKey: done.key, signatureUrl: done.url } : row)),
      );
    }
    setUploading(null);
  }

  function patchRow(index: number, patch: Partial<DesignSignatoryInput>) {
    setRows((old) => old.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  }

  function addRow() {
    if (rows.length >= 3) return;
    setRows((old) => [...old, { name: "", title: "", signatureKey: null, signatureUrl: null }]);
  }

  function removeRow(index: number) {
    setRows((old) => old.filter((_, at) => at !== index));
  }

  function save() {
    const next: typeof errors = {};
    if (title.trim().length < 3) next.title = "The certificate needs a title of at least three characters.";
    if (certifies.trim().length < 3) next.certifies = "Name the line above the holder's name, e.g. “This certifies that”.";

    const kept = rows.filter((row) => row.name.trim() || row.title.trim() || row.signatureKey);
    const incomplete = kept.some((row) => row.name.trim().length < 2 || row.title.trim().length < 2);
    if (incomplete) next.rows = "Every signatory needs a name and a role of at least two characters.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    start(async () => {
      const done = await reportAction(
        saveCertificateDesignAction({
          title: title.trim(),
          certifies: certifies.trim(),
          logoKey: logo?.key ?? null,
          signatories: kept.map((row) => ({
            name: row.name.trim(),
            title: row.title.trim(),
            signatureKey: row.signatureKey,
          })),
        }),
        () => "Certificate design saved. Every issued certificate now prints this face.",
      );
      if (done) router.refresh();
    });
  }

  const preview: CertificateDesignView = {
    title: title.trim() || "Certificate of Completion",
    certifies: certifies.trim() || "This certifies that",
    logoUrl: logo?.url ?? null,
    signatories: rows
      .filter((row) => row.name.trim() || row.title.trim() || row.signatureUrl)
      .map((row) => ({
        name: row.name.trim() || "Name",
        title: row.title.trim() || "Role",
        signatureUrl: row.signatureUrl,
      })),
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] xl:items-start">
      <div className="space-y-4">
      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <h2 className="text-[13.5px] font-semibold text-heading">The words</h2>
        <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
          Printed on every certificate, including certificates already issued — the face is live, the
          serial and holder are per-record.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="cert-title">Document title</Label>
            <Input
              id="cert-title"
              value={title}
              maxLength={80}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Certificate of Completion"
            />
            <FieldError>{errors.title}</FieldError>
          </div>
          <div>
            <Label htmlFor="cert-certifies">Line above the holder&apos;s name</Label>
            <Input
              id="cert-certifies"
              value={certifies}
              maxLength={80}
              onChange={(event) => setCertifies(event.target.value)}
              placeholder="This certifies that"
            />
            <FieldError>{errors.certifies}</FieldError>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <h2 className="text-[13.5px] font-semibold text-heading">The logo</h2>
        <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
          A PNG with a transparent background works best on the cream document. Without one the school
          lockup is printed instead.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="flex h-16 min-w-[9rem] items-center justify-center rounded-xl border border-dashed border-border bg-surface-2 px-3">
            {logo ? (
              <img src={logo.url} alt="Uploaded certificate logo" className="max-h-12 max-w-[10rem] object-contain" />
            ) : (
              <span className="text-[11.5px] text-muted-foreground">No logo uploaded</span>
            )}
          </div>
          <UploadButton label={logo ? "Replace logo" : "Upload logo"} busy={uploading === "logo"} onFile={chooseLogo} />
          {logo ? (
            <button
              type="button"
              onClick={() => setLogo(null)}
              className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-semibold text-heading transition-colors hover:border-danger hover:text-danger"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              Remove
            </button>
          ) : null}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[13.5px] font-semibold text-heading">Signatures</h2>
            <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
              Up to three. A scanned signature is printed above the name and role; leave the image out
              and the document prints the rule alone, ready to be signed by hand.
            </p>
          </div>
          <button
            type="button"
            onClick={addRow}
            disabled={rows.length >= 3}
            className="press inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[12px] font-semibold text-heading transition-colors hover:border-accent disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            Add signatory
          </button>
        </div>

        {rows.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border bg-surface-2 px-3 py-4 text-center text-[12px] text-muted-foreground">
            No signatories yet. The document prints the verification line only.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {rows.map((row, index) => (
              <li key={index} className="rounded-xl border border-border-soft bg-surface-2 p-3.5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor={`signatory-name-${index}`}>Name</Label>
                    <Input
                      id={`signatory-name-${index}`}
                      value={row.name}
                      maxLength={80}
                      placeholder="Prof. Ifeoma Adichie"
                      onChange={(event) => patchRow(index, { name: event.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor={`signatory-title-${index}`}>Role</Label>
                    <Input
                      id={`signatory-title-${index}`}
                      value={row.title}
                      maxLength={80}
                      placeholder="Programme Director"
                      onChange={(event) => patchRow(index, { title: event.target.value })}
                    />
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  <div className="flex h-12 min-w-[8rem] items-center justify-center rounded-lg border border-dashed border-border bg-surface px-2">
                    {row.signatureUrl ? (
                      <img
                        src={row.signatureUrl}
                        alt={`Signature for ${row.name || "this signatory"}`}
                        className="max-h-10 max-w-[8rem] object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-muted-foreground">No signature image</span>
                    )}
                  </div>
                  <UploadButton
                    label={row.signatureUrl ? "Replace signature" : "Upload signature"}
                    busy={uploading === index}
                    onFile={(file) => chooseSignature(index, file)}
                  />
                  {row.signatureUrl ? (
                    <button
                      type="button"
                      onClick={() => patchRow(index, { signatureKey: null, signatureUrl: null })}
                      className="press inline-flex h-9 items-center rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading transition-colors hover:border-accent"
                    >
                      Remove image
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => removeRow(index)}
                    className="press ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11.5px] font-semibold text-heading transition-colors hover:border-danger hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                    Remove signatory
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <FieldError>{errors.rows}</FieldError>
        <FieldError>{errors.upload}</FieldError>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={pending}
          className="press inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-[13px] font-semibold text-accent-contrast disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2.2} aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          )}
          Save the design
        </button>
        <p className="text-[11.5px] text-muted-foreground">
          Changes apply to every certificate the moment it is saved.
        </p>
      </div>
      </div>

      <div className="min-w-0 xl:sticky xl:top-6">
        <p className="eyebrow eyebrow-line">Live preview</p>
        <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
          A sample holder, drawn by the same component the public verification page uses. Save to
          apply the face to real certificates.
        </p>
        <div className="mt-3">
          <CertificateDocument design={preview} {...sample} />
        </div>
      </div>
    </div>
  );
}
