import type { ReactElement } from "react";
import { Resend } from "resend";
import { collections } from "@/lib/db/collections";
import type { EmailLogDoc } from "@/lib/db/types";

type SendEmailInput = {
  to: string;
  subject: string;
  template: string;
  react: ReactElement;
  userId?: string;
  payload?: Record<string, unknown>;
};

type SendEmailResult = { ok: boolean; skipped?: boolean; error?: string };

async function logEmail(doc: Omit<EmailLogDoc, "createdAt">) {
  try {
    const { emailLog } = await collections();
    await emailLog.insertOne({ ...doc, createdAt: new Date() });
  } catch {
    // Logging must never break the request or job that triggered the email.
  }
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM ?? "PIGD School of Biodiversity <noreply@schoolofbiodiversity.pigds.org>";
  const base = {
    to: input.to,
    subject: input.subject,
    template: input.template,
    userId: input.userId,
    payload: input.payload,
  };

  if (!apiKey) {
    await logEmail({ ...base, status: "skipped", error: "RESEND_API_KEY is not configured" });
    return { ok: false, skipped: true, error: "email_not_configured" };
  }

  try {
    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.send({
      from,
      to: input.to,
      subject: input.subject,
      react: input.react,
    });

    if (error) {
      await logEmail({ ...base, status: "failed", error: error.message, providerId: null });
      return { ok: false, error: error.message };
    }

    await logEmail({ ...base, status: "sent", providerId: data?.id ?? null, error: null });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown email error";
    await logEmail({ ...base, status: "failed", error: message });
    return { ok: false, error: message };
  }
}
