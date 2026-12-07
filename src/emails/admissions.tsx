import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { LOGO_ALT, LOGO_ON_DARK } from "./brand";
import { DEFAULT_CONTACT_EMAIL } from "@/lib/site";

type Shell = {
  preview: string;
  greeting: string;
  title: string;
  children: React.ReactNode;
};

/**
 * Applicant mail has no portal account to point at yet, so it goes out through
 * `sendEmail` directly instead of the user-keyed notification outbox.
 */
function Shell({ preview, greeting, title, children }: Shell) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Section style={styles.header}>
            <Img src={LOGO_ON_DARK} width={168} alt={LOGO_ALT} style={styles.logo} />
            <Text style={styles.sub}>Sanctuary of Grace · Kaduna</Text>
          </Section>
          <Section style={styles.content}>
            <Text style={styles.to}>{greeting}</Text>
            <Heading style={styles.title}>{title}</Heading>
            {children}
            <Hr style={styles.hr} />
            <Text style={styles.fine}>
              Questions? Reply to this email or write to {DEFAULT_CONTACT_EMAIL}. Please keep your
              reference number — it is how we find your file.
            </Text>
          </Section>
          <Section style={styles.footer}>
            <Text style={styles.fine}>PIGD School of Biodiversity · Sanctuary of Grace, Kaduna</Text>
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

export function AdmissionEmail({
  recipientName,
  regId,
  activateUrl,
  cohortName,
  startsOn,
  whatsappUrl,
}: {
  recipientName: string;
  regId: string;
  activateUrl: string;
  cohortName: string;
  startsOn: string;
  whatsappUrl?: string | null;
}) {
  return (
    <Shell
      preview={`Congratulations — you have been admitted to ${cohortName}`}
      greeting={`Hello ${recipientName},`}
      title="Congratulations — you are admitted"
    >
      <Text style={styles.text}>
        The review panel has read your application and is pleased to offer you a place on the{" "}
        <strong>{cohortName}</strong> cohort. Your student registration number is{" "}
        <strong>{regId}</strong> — you will need it on your certificate and in every class roster,
        so please keep it.
      </Text>
      <Text style={styles.text}>
        Classes begin on <strong>{startsOn}</strong>. To finish setting up your account, choose a
        password using the link below. It is single-use and expires in fourteen days, and we never
        send passwords by email.
      </Text>
      <Button href={activateUrl} style={styles.button}>
        Activate your student account
      </Button>
      {whatsappUrl ? (
        <Text style={styles.text}>
          <a href={whatsappUrl} style={styles.link}>
            Join the cohort WhatsApp community
          </a>{" "}
          — that is where facilitators post last-minute changes to class links.
        </Text>
      ) : null}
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
