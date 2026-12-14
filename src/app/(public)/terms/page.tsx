import type { Metadata } from "next";
import { LegalPage } from "@/components/public/legal";
import { programmeSetting } from "@/lib/services/programme";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Terms of use",
  description:
    "The rules that apply to applicants, students, facilitators and staff using the School of Biodiversity platform: accounts, coursework, examinations, certificates, conduct and the limits of what we promise.",
};

/**
 * Same discipline as the privacy notice: every clause here describes something the platform
 * actually does or actually refuses. "Changing your password signs you out everywhere" is true
 * because `revokeSessionsOnPasswordReset` is set; the assistant clause is true because the
 * route has no tools and is grounded on public data only. Needs a lawyer's read before it is
 * relied on as a contract.
 */
const LAST_REVIEWED = new Date("2026-12-07T00:00:00+01:00");

export default async function TermsPage() {
  const settings = await programmeSetting();
  const mail = (
    <a
      href={`mailto:${settings.contactEmail}`}
      className="font-semibold text-accent-strong underline underline-offset-4"
    >
      {settings.contactEmail}
    </a>
  );

  return (
    <LegalPage
      eyebrow="Legal"
      title="Terms of use"
      intro={`These terms govern your use of the ${settings.name} platform — the public site, the application form, the student portal, the online classes and the admin area. Which parts apply to you depends on whether you are applying, teaching, studying or running the programme.`}
      updated={LAST_REVIEWED}
      related={{ href: "/privacy", label: "Privacy notice" }}
      summary={[
        "Applying costs nothing, and there is no payment collected anywhere on this platform.",
        "Everything you submit must be yours and must be true. A falsified document ends an application and can void a certificate.",
        "One account per person. You are responsible for what happens under your sign-in.",
        "Course materials are licensed to you for your own study during the programme — they are not yours to redistribute.",
        "The programme is education. It is not a professional licence, a job guarantee or an immigration credential.",
      ]}
      contact={
        <>
          Anything here you cannot reconcile with what the platform does is a fault in this page —
          tell us at {mail} and we will fix the wording, not just the behaviour.
        </>
      }
      sections={[
        {
          h: "Using the platform is agreeing to these terms",
          p: [
            "When you apply, sign in, teach a class or mark work on this site, you accept these terms and our privacy notice. If you are applying on behalf of an organisation, you confirm you are authorised to bind it. If you do not agree, do not use the platform — write to us instead, and we will answer without requiring an account.",
          ],
        },
        {
          h: "Applying",
          p: [
            "One application per person per cohort. Applying twice does not increase your chances; the register is deduplicated on the email address you apply with, and a second application is treated as a note against the first.",
          ],
          bullets: [
            "The information you give must be accurate and your own. The school certificate you upload must be a genuine document issued to you.",
            "You may save a draft and come back. A draft lives in your own browser until you submit it, so clearing your browser data before submitting loses it.",
            "Applying is free. No fee is collected anywhere on this platform today; if that ever changes, the fee and the refund rules will be published on the programme page before anyone is asked for money.",
            "The application window you see on the form is the window recorded for your cohort, in UTC+1. A deadline without a clock on it is not a deadline, so ours carries one.",
            "Submission is not admission. You are admitted when the panel says so and you have activated the account we invite you to.",
          ],
        },
        {
          h: "Your account",
          bullets: [
            "One account, one person. Do not share your password or let anyone else sign in as you, including a colleague or a classmate.",
            "You are responsible for activity under your account. If you think someone else has it, change your password and tell us — changing it signs out every other device holding that session.",
            "Use a real email address that stays yours for the length of the programme. Certificates and results are announced there.",
            "If you are admitted, your name on the certificate is the name on your application. A correction after that is a records amendment: it needs a supporting document, because it changes a legal record rather than a preference.",
          ],
        },
        {
          h: "The programme and its dates",
          p: [
            "The programme runs nine months, in nine modules, with one online class a month and an assessment at the end of each quarter. The dates published for your cohort are what you are admitted against. We may move a class, substitute a facilitator or reorder modules when the programme needs it; what we will not change without notice is the qualification, the assessment rules or the certificate. Every date on the platform is shown in UTC+1.",
            "A class may be cancelled or rescheduled. The portal is the authoritative notice: we deliberately do not send Google Calendar invitations to students, so “I did not get an invite” is not a defence to a missed class — check the portal.",
          ],
        },
        {
          h: "Online classes",
          p: [
            "Classes run on Google Meet. The room is created on the facilitating lecturer's own Google account, so Google's terms and availability apply to the meeting itself, and we cannot be responsible for Google. Join from the link in the portal a few minutes early; a room may close shortly after its scheduled start so that latecomers do not disrupt a session.",
            "Attendance is recorded by check-in in the portal within the window shown on the class. If the window closes while you are still trying to check in, tell the office and say what happened — we would rather correct a record than let a connection cost you attendance.",
          ],
        },
        {
          h: "Coursework and examinations",
          bullets: [
            "Everything you submit must be your own work. Acknowledge sources; do not submit another person's writing, generated or human, as yours.",
            "Timed attempts are enforced by the server, not only by your browser. Your answers are saved as you type so a dropped connection does not cost you the paper, and the server closes an attempt whose window has expired.",
            "Submit early. A submission that lands after the deadline is late, whatever your clock said while you were uploading.",
            "Do not try to get around the timer, the submission guard or the attempt limit. Attempting it is a breach even if nothing is gained.",
            "Academic misconduct — plagiarism, personation, or an attempt to reach another candidate's paper — can void a result, and where it is discovered after graduation it can lead to a certificate being revoked.",
          ],
        },
        {
          h: "The programme assistant",
          p: [
            "The question box answers from public programme information and nothing else. It has no tools, cannot look up a student, and is not an official decision from the school: if it states a rule, the office's answer is the one that counts. It can be wrong, and it can be unavailable. Do not use it to produce coursework — that is a misuse of a study aid and would be judged as such.",
          ],
        },
        {
          h: "Acceptable use",
          p: ["You agree not to:"],
          bullets: [
            "attempt to reach another student's record, an admin area you are not assigned to, or any function by going around the access checks;",
            "probe, overload, or disrupt the service, including by automating submissions or scraping materials or results;",
            "upload malware, or upload another person's personal data or documents without their permission;",
            "forge or alter a document, a result, or a certificate, including by editing a page in your own browser;",
            "redistribute course materials beyond your own study, or post them somewhere public;",
            "use the platform for anything unlawful, or in a way that harasses or endangers a member of staff, a facilitator or another student.",
          ],
        },
        {
          h: "Course materials and ownership",
          p: [
            "The slides, readings, recordings, question papers and assessment briefs belong to the School of Biodiversity and to the people who wrote them. You get a personal, non-transferable licence to use them for your own study during the programme, and that licence ends when your enrolment does. Work you submit belongs to you; we keep a copy because we have to mark it and because your result depends on it. Third-party readings remain the property of their rights-holders and are shared for teaching.",
          ],
        },
        {
          h: "Results, certificates and revocation",
          p: [
            "A certificate is issued when you meet the published rules for your cohort. It carries a serial and a verification link. We may revoke a certificate where the result behind it is voided, where it was obtained by dishonesty, or where the record it rests on turns out to be false — a revoked certificate still resolves, and says that it has been revoked, so that an employer is never left looking at a page that says nothing. Revocation is decided by the programme lead after hearing you, not automatically.",
          ],
        },
        {
          h: "Availability, changes and suspension",
          p: [
            "We run the platform to a high standard and monitor it, but we do not promise uninterrupted availability: there will be maintenance, deployments, and occasions when an upstream provider fails. The protections that matter to you are built for that — drafts survive a dropped connection, submissions are idempotent so a retry does not double-record, and the portal restores where you left off.",
            "We may suspend an account where it is necessary to protect students, staff or the integrity of an assessment, or following a breach of these terms. You will be told why, and you may reply. You may withdraw from the programme at any time by writing to the office; your record up to that point stays with the school as described in the privacy notice.",
          ],
        },
        {
          h: "What we do not promise",
          p: [
            "This programme is education. It does not by itself license you to practise, admit you to any register, guarantee employment or an income, or serve as an immigration or academic credential anywhere other than where an institution chooses to recognise it. Grading reflects the academic judgement of the panel.",
            "To the extent the law allows, the platform is provided as it is, and we are not liable for indirect or consequential loss arising from its use. Nothing here excludes a liability that cannot lawfully be excluded, and no clause in these terms limits a data-protection right the law gives you.",
          ],
        },
        {
          h: "Governing law",
          p: [
            "These terms are governed by the law of the jurisdiction in which the school's operator is established, and its courts have jurisdiction. Before anyone goes anywhere, write to us: most disputes about a grade, a deadline or a missed class are settled by a person looking at the record.",
          ],
        },
        {
          h: "Changes to these terms",
          p: [
            "The date at the top moves when the text does. A change that affects an enrolled student's obligations is announced by email and in the portal before it applies to them; a change that only clarifies wording takes effect when it is posted.",
          ],
        },
      ]}
    />
  );
}
