import type { Metadata } from "next";
import { LegalPage } from "@/components/public/legal";
import { programmeSetting } from "@/lib/services/programme";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacy notice",
  description:
    "What the School of Biodiversity platform collects from applicants, students and facilitators, why it is collected, who else handles it, how long it is kept and how to exercise your rights.",
};

/**
 * Written against the code that runs on this domain rather than against a template, so every
 * claim below has a source in the repository: the fields come from
 * `src/lib/validation/application.ts`, the retention periods from `src/lib/jobs/cleanup.ts`,
 * the scrubbing rules from `src/lib/sentry-filter.ts` and what a verifier sees from
 * `src/app/(public)/verify/[token]/page.tsx`. Keep it true when those change — this page is
 * the URL Google's verification review opens, and it is the document an applicant's consent
 * on `/apply` points at. It still needs a lawyer's read before it is relied on as advice.
 */
const LAST_REVIEWED = new Date("2026-12-07T00:00:00+01:00");

export default async function PrivacyPage() {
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
      title="Privacy notice"
      intro={`This notice covers ${settings.name} and the platform at schoolofbiodiversity.pigds.org — the public site, the application form, the student portal and the admin area. It says what we collect, what we do with it, who else touches it and how to get it corrected or removed.`}
      updated={LAST_REVIEWED}
      related={{ href: "/terms", label: "Terms of use" }}
      summary={[
        "We collect only what a nine-month programme needs: who you are, the documents you upload, your coursework, your marks.",
        "We do not sell personal data, and this site carries no advertising, analytics or social-media trackers.",
        "Your documents sit in private storage and are only ever opened through a short-lived signed link.",
        "Someone verifying your certificate sees your name, the programme, the cohort, the award and the date — never your marks or contact details.",
        `Ask for a copy, a correction or deletion at ${settings.contactEmail}. We answer within 30 days.`,
      ]}
      contact={
        <>
          Questions about this notice, or a request about your own record, go to {mail}. Write from
          the address on your account where you can, so we can match the request to the right person
          without asking for more than we need.
        </>
      }
      sections={[
        {
          h: "Who is responsible",
          p: [
            `${settings.name}, part of PIGD, based in Kaduna, Nigeria, is the data controller for the information described here. That means we decide why and how it is processed, and we are the party to write to — not the companies listed under “Who else handles it”, which process data on our instructions.`,
          ],
        },
        {
          h: "What we collect, and why",
          p: [
            "The table is the complete list. Anything we do not name here, we do not collect.",
          ],
          rows: [
            {
              term: "When you apply",
              detail:
                "Your full name, email address, phone number, WhatsApp number (optional), country, city, date of birth, highest qualification, your written statement of purpose, your O'Level certificate and a passport-style photograph. We need these to assess the application, to reach you, and to print a correct name and date on a certificate if you are admitted.",
            },
            {
              term: "When you sign in",
              detail:
                "An account holding your name, email address, role and a hashed password verifier — never the password itself, which we cannot read back. Sessions are stored in our database so we can end them.",
            },
            {
              term: "When you are admitted",
              detail:
                "A registration number generated from the cohort's numbering template, your cohort, and your module enrolments. The registration number follows you across results, certificates and every record of your work.",
            },
            {
              term: "While you study",
              detail:
                "Attendance check-ins (which session, and when you checked in — not your location), the assignments you submit and the files you upload, your answers in timed assessments, the marks and feedback recorded against you, and any documents you add to your profile.",
            },
            {
              term: "When you graduate",
              detail:
                "Your result, the certificate serial printed on your certificate, and the random token in your verification link.",
            },
            {
              term: "If you teach a class",
              detail:
                "A facilitator who connects Google gives us an access token and a refresh token for their own Google account, which we use to create and update the Meet room for their class. The tokens are encrypted with AES-256-GCM at rest, are never sent to a browser, and are never written into an audit entry.",
            },
            {
              term: "Automatically",
              detail:
                "The IP address of a request, so a sign-in, an application submit, an exam submit or the assistant cannot be hammered past a rate limit; and, when something breaks, a crash report containing the failing path and stack trace.",
            },
            {
              term: "What we never ask for",
              detail:
                "Your gender, religion, ethnicity, health information, political opinion, or card or bank details. There is no payment on this platform today, so there is no card data to hold. We do not follow you across other websites.",
            },
          ],
        },
        {
          h: "Who else handles it",
          p: [
            "These are the only third parties that process anything on our behalf. Each one is under contract for the service and receives the minimum it needs to do that job.",
          ],
          rows: [
            {
              term: "Our own server",
              detail:
                "The application and the database run on a server we operate. All traffic reaches it over HTTPS, and the database itself is not reachable from the internet.",
            },
            {
              term: "Cloudflare R2",
              detail:
                "Object storage for the files you upload and for newsroom images. Applicant and student documents live in a private bucket with no public URLs; only newsroom images are published.",
            },
            {
              term: "Cloudflare DNS and cron",
              detail:
                "Domain name resolution, and a scheduled request that wakes our reminder jobs. No personal data is stored there.",
            },
            {
              term: "Resend",
              detail:
                "Email delivery: your address, your name as it appears in the greeting and the message body. They record delivery, not more.",
            },
            {
              term: "Upstash Redis",
              detail:
                "Short-lived counters for rate limiting — for example how many sign-in attempts came from one address. Not document contents.",
            },
            {
              term: "Sentry",
              detail:
                "Crash reports, on their European infrastructure. Names, email addresses, IP addresses, request and response bodies, database parameters and assistant prompt text are removed in our own code before a report is sent, and certificate, sign-in and storage tokens are redacted out of URLs. That filtering has a test attached to it, because a scrubber that quietly stops working is a leak nobody sees.",
            },
            {
              term: "NVIDIA NIM",
              detail:
                "The question you type into the programme assistant, plus public programme information used to ground the answer. It receives no student records.",
            },
            {
              term: "Google",
              detail:
                "For a facilitator who connects their calendar: the class title, date, time and the Meet room. The consent screen you see there is Google's, and their own terms apply to that connection. Students join a Meet link; we do not send Google account data for them.",
            },
          ],
        },
        {
          h: "Google user data and Limited Use",
          p: [
            "A facilitator who connects Google grants one scope: calendar.events. We use it for one purpose — to create, move and cancel the calendar event that carries their class and its Google Meet room. We do not read anything else on that calendar, and we do not use the access for advertising, profiling or any purpose unrelated to running the class.",
            "School of Biodiversity's use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. We do not transfer Google user data to third parties, do not use it to train or improve machine-learning models, and do not allow humans to read it except where you have given specific consent, where it is needed for security or to comply with the law, or where it has been aggregated and used for internal operations.",
            "Access is revoked in either of two ways, and both take effect at Google: press Disconnect in the timetable, or open your Google Account, go to Security, then Your connections to third-party apps, select School of Biodiversity and remove access. Either way we delete the stored tokens. Classes already created on your calendar stay there, and you can delete them like any other event.",
          ],
        },
        {
          h: "Cookies and browser storage",
          p: [
            "Everything we store in your browser is functional: it keeps you signed in, keeps the theme you chose, or keeps your work if a connection drops. Nothing here is used for advertising or for tracking you across websites, which is why there is no consent wall — you can clear it all at any time from your browser settings and the only cost is signing in again.",
          ],
          rows: [
            {
              term: "Session cookie",
              detail:
                "Identifies you as signed in. HttpOnly and SameSite=Lax, so scripts on other pages cannot read it. It ends when you sign out or it expires.",
            },
            {
              term: "Theme cookie",
              detail: "Remembers light or dark, so the page does not flash the wrong colour. Kept for a year.",
            },
            {
              term: "One-time sign-in cookie",
              detail:
                "When a facilitator connects Google, a short random value is set for about ten minutes to prove the request coming back from Google is the one we started. It is deleted as soon as the flow finishes.",
            },
            {
              term: "Application and exam drafts",
              detail:
                "Your typing is saved in your own browser's local storage while you work, so a dropped connection or a back button does not cost you the form or the paper. It never leaves your device until you press submit, and it is cleared once the submission lands.",
            },
          ],
        },
        {
          h: "How long we keep it",
          rows: [
            {
              term: "In-app notifications",
              detail: "Deleted 90 days after you read them.",
            },
            {
              term: "Email delivery logs",
              detail: "Deleted after 180 days.",
            },
            {
              term: "Job run records",
              detail: "Deleted after 30 days.",
            },
            {
              term: "Uploads never submitted",
              detail:
                "If you reserve an upload and the application is never sent, the file and its record are removed when the reservation expires. A filename is applicant data, so it is not kept for forensics.",
            },
            {
              term: "Applications",
              detail:
                "Applications we have decided on stay in the review queue while the register for that cohort is being compiled, and after that we keep them while an admission may still be disputed. Ask us to delete yours and we will — a rejected application is not something we insist on holding.",
            },
            {
              term: "Academic records and certificates",
              detail:
                "Kept. A transcript has to be reproducible years after the cohort ends, and a verification link an employer opens has to keep answering. If you ask us to close your account we remove your login and your working data, but the certificate serial and the name printed on it stay in the register — otherwise a certificate you have already shown someone stops verifying. This is the one place where “delete everything” cannot be honoured exactly, so we say so plainly.",
            },
            {
              term: "Audit log",
              detail:
                "Every change a member of staff makes is recorded with who made it, what changed and when. We keep it for the life of the register because the questions it answers — who moved this grade, when was this certificate revoked — are usually asked long afterwards.",
            },
          ],
        },
        {
          h: "What someone verifying your certificate sees",
          p: [
            "Your verification page is public by design: the link itself is the credential, so an employer does not need an account with us. It shows your name as printed, the programme, the cohort, the award, the serial, the date of issue and whether the certificate is still valid. It does not show marks, attendance, your email address or anything else about you. The page is excluded from search engines and is reachable only through the link on your certificate, which is a random token rather than a guessable number.",
            "Treat that link as you would a document: it is safe to give an employer, and it is not private from someone you forward it to.",
          ],
        },
        {
          h: "Your rights",
          p: [
            "Under the Nigeria Data Protection Act 2023 — and, for applicants outside Nigeria, your own law — you have the following rights over your own record. Write to us and we will confirm who you are before acting on any of them.",
          ],
          bullets: [
            "Access: a copy of what we hold about you, in a readable form.",
            "Correction: fix anything wrong. A change to your name, date of birth or a certificate is treated as a records amendment and needs a supporting document, because it alters a legal record rather than a preference.",
            "Deletion: remove your data, subject to the register exception described above.",
            "Objection and portability: object to a use we have not described here, or ask for your data in a form you can take elsewhere.",
            "Withdraw consent: stop the processing you agreed to. Withdrawing it after admission may mean we cannot deliver the programme, and we will tell you that before we act.",
            "Complain: to us first, and then to the Nigeria Data Protection Commission or your own national authority.",
          ],
        },
        {
          h: "How we protect it",
          bullets: [
            "Every request is served over HTTPS with a real certificate and strict transport security; the database listens only on the server itself.",
            "Passwords are hashed, and changing a password signs out every other device holding that account.",
            "Permissions are checked on the server for every action and every page — a student's queries are scoped to their own record, never to whatever a URL says, and hiding a button in the interface is not treated as a control.",
            "Uploads are checked for type and size twice, once in your browser and again on the server, and are private by default.",
            "Submissions that could be retried — an application, an attendance check-in, an exam — carry an idempotency key, so a bad connection cannot create two records or send you the same email twice.",
            "Repeated sign-in attempts, uploads, exam submissions and assistant questions are rate-limited per account and per address.",
            "Content that comes from a person is escaped by React and never injected as HTML; a per-request Content-Security-Policy nonce is attached to every page.",
            "Server logs are structured, errors are monitored, and the crash reports leave our names and tokens behind (see above).",
          ],
          p: [
            "No system is unbreakable. If a breach happens that affects you, we will tell you and the regulator what we know within the time the law requires. If you think you have found a weakness in this platform, write to us before telling anyone else — we would rather fix it than be embarrassed.",
          ],
        },
        {
          h: "Age",
          p: [
            "The programme is for applicants aged 16 and over, and the form refuses a date of birth below that rather than merely asking. If we discover we hold an application from someone below the minimum, we delete it and tell them.",
          ],
        },
        {
          h: "Applicants outside Nigeria",
          p: [
            "The programme is open internationally, and the information you give us is stored on our server and with the processors named above, several of which operate outside Nigeria. If the law of your country requires a specific safeguard for that transfer, write to us and we will tell you exactly which of those systems hold your record and what we can offer.",
          ],
        },
        {
          h: "The programme assistant",
          p: [
            "The question box on the programme page sends what you type to a third-party language model along with public programme information. It cannot see applications, students, marks or messages, and it holds no conversation about you. Please do not type your registration number, an exam answer, or anything you would not want processed outside this site — you will get a better answer, and a faster one, by writing to the office.",
          ],
        },
        {
          h: "If this notice changes",
          p: [
            "The date at the top of this page moves whenever the text does. A change that affects what we collect or who it goes to is announced by email and in the portal to everyone with an active account before it takes effect, rather than waiting for you to come back and read it.",
          ],
        },
      ]}
    />
  );
}
