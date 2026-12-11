"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Save } from "lucide-react";
import { FieldError, Input, Label, Select } from "@/components/ui/input";
import { updateCertificateAction } from "@/lib/actions/certificates";
import { reportAction } from "@/lib/toast";

/**
 * Corrects the face of one issued certificate. The serial and the verification
 * token are shown but not editable: they are what a printed copy and an
 * employer's bookmark already resolve to, so a form that could change them would
 * break every copy in circulation.
 */

export type CertificateEditValue = {
  id: string;
  serial: string;
  holderName: string;
  programme: string;
  award: string;
  issuedAt: string;
  status: "issued" | "revoked";
};

const AWARDS = ["", "Distinction", "Upper Credit", "Credit", "Lower Credit", "Pass"] as const;
type AwardValue = (typeof AWARDS)[number];

export function CertificateEditForm({ certificate }: { certificate: CertificateEditValue }) {
  const router = useRouter();
  const [holderName, setHolderName] = useState(certificate.holderName);
  const [programme, setProgramme] = useState(certificate.programme);
  const [award, setAward] = useState<AwardValue>(
    AWARDS.find((value) => value === certificate.award) ?? "",
  );
  const [issuedAt, setIssuedAt] = useState(certificate.issuedAt);
  const [errors, setErrors] = useState<{ holderName?: string; programme?: string; issuedAt?: string }>({});
  const [pending, start] = useTransition();

  const locked = certificate.status === "revoked";

  function save() {
    const next: typeof errors = {};
    if (holderName.trim().length < 2) next.holderName = "The holder's name is at least two characters.";
    if (programme.trim().length < 3) next.programme = "Name the programme as it should appear on the face.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(issuedAt)) next.issuedAt = "Pick the issue date.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    start(async () => {
      const done = await reportAction(
        updateCertificateAction({
          id: certificate.id,
          holderName: holderName.trim(),
          programme: programme.trim(),
          award,
          issuedAt,
        }),
        () => `Serial ${certificate.serial} updated. The public verification page now prints the corrected face.`,
      );
      if (done) router.refresh();
    });
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div>
        <h2 className="text-[13.5px] font-semibold text-heading">What is printed</h2>
        <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
          {locked
            ? "This serial was withdrawn. A withdrawn certificate is a closed record — it cannot be corrected, because verification answers “withdrawn” and an edit would quietly launder that."
            : "Corrects this one certificate. The serial and the verification link stay exactly as issued."}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="cert-holder">Holder name</Label>
          <Input
            id="cert-holder"
            value={holderName}
            maxLength={120}
            disabled={locked}
            onChange={(event) => setHolderName(event.target.value)}
          />
          <FieldError>{errors.holderName}</FieldError>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="cert-programme">Programme wording</Label>
          <Input
            id="cert-programme"
            value={programme}
            maxLength={160}
            disabled={locked}
            onChange={(event) => setProgramme(event.target.value)}
          />
          <FieldError>{errors.programme}</FieldError>
        </div>
        <div>
          <Label htmlFor="cert-award">Award class</Label>
          <Select
            id="cert-award"
            value={award}
            disabled={locked}
            onChange={(event) => setAward(event.target.value as AwardValue)}
          >
            {AWARDS.map((value) => (
              <option key={value} value={value}>
                {value || "No award class"}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="cert-issued">Date of issue</Label>
          <Input
            id="cert-issued"
            type="date"
            value={issuedAt}
            disabled={locked}
            onChange={(event) => setIssuedAt(event.target.value)}
          />
          <FieldError>{errors.issuedAt}</FieldError>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="cert-serial">Serial (fixed)</Label>
          <Input id="cert-serial" value={certificate.serial} readOnly disabled className="tabular-nums" />
        </div>
      </div>

      {locked ? null : (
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
          Save corrections
        </button>
      )}
    </div>
  );
}
