import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";
import { LOGO_ALT, LOGO_ON_DARK } from "./brand";
import { DEFAULT_CONTACT_EMAIL } from "@/lib/site";

type Shell = {
  preview: string;
  greeting: string;
  title: React.ReactNode;
  children: React.ReactNode;
  /** The closing note above the footer. `null` omits it entirely. */
  fine?: React.ReactNode | null;
  signature?: React.ReactNode;
  footer?: React.ReactNode;
};

/**
 * Applicant mail has no portal account to point at yet, so it goes out through
 * `sendEmail` directly instead of the user-keyed notification outbox.
 */
function Shell({ preview, greeting, title, children, fine, signature, footer }: Shell) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Section style={styles.header}>
            <Img src={LOGO_ON_DARK} width={168} alt={LOGO_ALT} style={styles.logo} />
            <Text style={styles.sub}>A global online school · open worldwide</Text>
          </Section>
          <Section style={styles.content}>
            <Text style={styles.to}>{greeting}</Text>
            <Heading style={styles.title}>{title}</Heading>
            {children}
            {signature}
            {fine === null ? null : (
              <>
                <Hr style={styles.hr} />
                <Text style={styles.fine}>
                  {fine ?? (
                    <>
                      Questions? Reply to this email or write to {DEFAULT_CONTACT_EMAIL}. Please keep
                      your reference number — it is how we find your file.
                    </>
                  )}
                </Text>
              </>
            )}
          </Section>
          <Section style={styles.footer}>
            <Text style={styles.fine}>
              {footer ?? "School of Biodiversity · schoolofbiodiversity.pigds.org"}
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

function Ref({ value }: { value: string }) {
  return (
    <Section style={styles.refBox}>
      <Text style={styles.refLabel}>Your application reference</Text>
      <Text style={styles.refValue}>{value}</Text>
    </Section>
  );
}

export function ApplicationReceivedEmail({
  recipientName,
  ref,
  reviewNote,
  trackUrl,
}: {
  recipientName: string;
  ref: string;
  reviewNote: string;
  trackUrl: string;
}) {
  return (
    <Shell
      preview={`Application received — ${ref}`}
      greeting={`Hello ${recipientName},`}
      title="Your application is with the review panel"
    >
      <Ref value={ref} />
      <Text style={styles.text}>
        Thank you for applying to the School of Biodiversity. We have your details and your
        documents, and nothing further is needed from you right now.
      </Text>
      <Text style={styles.text}>{reviewNote}</Text>
      <Button href={trackUrl} style={styles.button}>
        Track this application
      </Button>
    </Shell>
  );
}

function Contact({ email = DEFAULT_CONTACT_EMAIL }: { email?: string }) {
  return (
    <a href={`mailto:${email}`} style={styles.link}>
      {email}
    </a>
  );
}

export function AdmissionEmail({
  recipientName,
  regId,
  activateUrl,
  cohortName,
  startsOn,
}: {
  recipientName: string;
  regId: string;
  activateUrl: string;
  cohortName: string;
  startsOn: string;
}) {
  // The details block is labelled "Cohort", so it carries the code (C2027), not the
  // full name the sentence above already says in words.
  const cohortCode = /^Cohort\s+(.+)$/i.exec(cohortName)?.[1] ?? cohortName;
  const details: [string, React.ReactNode][] = [
    ["Programme", "School of Biodiversity"],
    ["Cohort", cohortCode],
    ["Student registration number", <strong key="reg">{regId}</strong>],
    ["Classes begin", startsOn],
  ];
  return (
    <Shell
      preview={`Congratulations — you have been admitted to ${cohortName}`}
      greeting={`Dear ${recipientName},`}
      title="Congratulations! You have been admitted to the School of Biodiversity."
      fine={null}
      footer={
        <>
          You are receiving this email because you applied to the School of Biodiversity. If you
          did not apply, please ignore this message or let us know at <Contact />.
        </>
      }
      signature={
        <Section style={styles.signature}>
          <Text style={styles.text}>
            Once again, congratulations. We look forward to welcoming you to the School of
            Biodiversity and learning alongside you.
          </Text>
          <Text style={styles.signatureLine}>Warm regards,</Text>
          <Text style={styles.signatureName}>Admissions Team</Text>
          <Text style={styles.signatureOrg}>School of Biodiversity</Text>
          <Text style={styles.signatureOrg}>
            A nine-month, live-online school in biodiversity science and conservation practice
          </Text>
          <Text style={styles.signatureOrg}>
            <Contact /> | schoolofbiodiversity.pigds.org
          </Text>
        </Section>
      }
    >
      <Text style={styles.text}>
        We are delighted to tell you that our review panel has accepted your application. We are
        pleased to offer you a place in <strong>{cohortName}</strong>.
      </Text>

      <Text style={styles.subhead}>Your admission details</Text>
      <Section style={styles.details}>
        {details.map(([label, value]) => (
          <Row key={label}>
            <Column style={styles.detailLabel}>{label}</Column>
            <Column style={styles.detailValue}>{value}</Column>
          </Row>
        ))}
      </Section>
      <Text style={styles.text}>
        Please keep your registration number safe. You will need it for class registers,
        assessments and your certificate.
      </Text>

      <Text style={styles.subhead}>Next step: activate your student account</Text>
      <Text style={styles.text}>
        To complete your enrolment, please set a password for your student account using the
        button below.
      </Text>
      <Button href={activateUrl} style={styles.button}>
        Activate your student account
      </Button>
      <Text style={styles.note}>
        This link can be used only once and expires in 14 days. If it expires, contact us and we
        will send you a new one. For your security, we will never send your password by email.
      </Text>

      <Text style={styles.subhead}>Before classes begin</Text>
      <Text style={styles.bullet}>• Activate your student account as soon as possible.</Text>
      <Text style={styles.bullet}>
        • Look out for an email with your timetable, class links and onboarding information before
        the start date.
      </Text>
      <Text style={styles.bullet}>
        • Add <strong>{DEFAULT_CONTACT_EMAIL}</strong> to your contacts so our emails do not go to
        spam.
      </Text>

      <Text style={styles.text}>
        If you have any questions, reply to this email or write to us at <Contact />.
      </Text>
    </Shell>
  );
}

export function DecisionEmail({
  recipientName,
  title,
  intro,
  body,
  trackUrl,
}: {
  recipientName: string;
  title: string;
  intro: string;
  body: string;
  trackUrl: string;
}) {
  return (
    <Shell preview={title} greeting={`Hello ${recipientName},`} title={title}>
      <Text style={styles.text}>{intro}</Text>
      {body ? <Text style={styles.text}>{body}</Text> : null}
      <Button href={trackUrl} style={styles.button}>
        View your application status
      </Button>
    </Shell>
  );
}

const styles = {
  body: { backgroundColor: "#F7F3EA", margin: 0, padding: "32px 12px", fontFamily: "Montserrat, Arial, sans-serif" },
  container: {
    backgroundColor: "#FFFDF8",
    borderRadius: "16px",
    border: "1px solid #DCD4C4",
    maxWidth: "560px",
    margin: "0 auto",
    overflow: "hidden",
  },
  header: { backgroundColor: "#072319", padding: "20px 24px" },
  logo: { display: "block", margin: "0 0 6px" },
  brand: { color: "#F3EEDF", fontSize: "13px", fontWeight: 600, margin: 0 },
  sub: { color: "#9FB4A6", fontSize: "10px", margin: "2px 0 0" },
  content: { padding: "24px" },
  to: { color: "#16231C", fontSize: "13px", margin: "0 0 6px" },
  title: {
    color: "#0C3325",
    fontFamily: "Georgia, serif",
    fontSize: "22px",
    fontWeight: 500,
    margin: "0 0 12px",
    lineHeight: 1.25,
  },
  text: { color: "#3F4E45", fontSize: "13.5px", lineHeight: 1.65, margin: "0 0 14px" },
  subhead: {
    color: "#0C3325",
    fontSize: "14px",
    fontWeight: 700,
    margin: "22px 0 10px",
    lineHeight: 1.4,
  },
  details: {
    backgroundColor: "#F1EADC",
    border: "1px solid #DCD4C4",
    borderRadius: "12px",
    padding: "6px 16px",
    margin: "0 0 14px",
    width: "100%",
  },
  detailLabel: {
    color: "#6B7A70",
    fontSize: "12px",
    padding: "7px 12px 7px 0",
    verticalAlign: "top",
    width: "42%",
  },
  detailValue: {
    color: "#16231C",
    fontSize: "12.5px",
    fontWeight: 600,
    padding: "7px 0",
    verticalAlign: "top",
  },
  note: { color: "#6B7A70", fontSize: "11.5px", lineHeight: 1.6, margin: "12px 0 0" },
  bullet: { color: "#3F4E45", fontSize: "13px", lineHeight: 1.6, margin: "0 0 8px", paddingLeft: "4px" },
  signature: { margin: "20px 0 0" },
  signatureLine: { color: "#3F4E45", fontSize: "13.5px", margin: "0 0 10px" },
  signatureName: { color: "#0C3325", fontSize: "13.5px", fontWeight: 700, margin: "0 0 2px" },
  signatureOrg: { color: "#5E6C63", fontSize: "12px", lineHeight: 1.6, margin: 0 },
  link: { color: "#0C3325", fontWeight: 600 },
  refBox: {
    backgroundColor: "#F1EADC",
    border: "1px solid #DCD4C4",
    borderRadius: "12px",
    padding: "14px 16px",
    margin: "0 0 16px",
  },
  refLabel: { color: "#6B7A70", fontSize: "10px", letterSpacing: "0.12em", textTransform: "uppercase", margin: "0 0 4px" },
  refValue: { color: "#0C3325", fontSize: "20px", fontWeight: 700, letterSpacing: "0.04em", margin: 0 },
  button: {
    backgroundColor: "#0C3325",
    borderRadius: "10px",
    color: "#F5F0E3",
    display: "inline-block",
    fontSize: "13px",
    fontWeight: 600,
    padding: "11px 20px",
    textDecoration: "none",
  },
  hr: { borderColor: "#EAE3D4", margin: "22px 0 14px" },
  fine: { color: "#5E6C63", fontSize: "10.5px", lineHeight: 1.55, margin: 0 },
  footer: { backgroundColor: "#F4F0E6", padding: "14px 24px" },
} as const;
