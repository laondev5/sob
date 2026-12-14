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
import { PRODUCTION_ORIGIN } from "@/lib/site";

type Props = {
  recipientName: string;
  title: string;
  body: string;
  href?: string;
  appUrl?: string;
};

export function NotificationEmail({
  recipientName,
  title,
  body,
  href,
  appUrl = process.env.NEXT_PUBLIC_APP_URL ?? PRODUCTION_ORIGIN,
}: Props) {
  return (
    <Html>
      <Head />
      <Preview>{title}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Section style={styles.header}>
            <Img
              src={`${appUrl.replace(/\/+$/, "")}/brand/lockup-knockout.png`}
              width={168}
              alt={LOGO_ALT}
              style={styles.logo}
            />
            <Text style={styles.sub}>A global online school · open worldwide</Text>
          </Section>
          <Section style={styles.content}>
            <Text style={styles.to}>Hello {recipientName},</Text>
            <Heading style={styles.title}>{title}</Heading>
            <Text style={styles.text}>{body}</Text>
            {href ? (
              <Button href={`${appUrl}${href}`} style={styles.button}>
                Open in the portal
              </Button>
            ) : null}
            <Hr style={styles.hr} />
            <Text style={styles.fine}>
              You are receiving this because you are enrolled in the School of Biodiversity.
              Manage reminders in your profile.
            </Text>
          </Section>
          <Section style={styles.footer}>
            <Text style={styles.fine}>
              School of Biodiversity · schoolofbiodiversity.pigds.org
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const styles = {
  body: {
    backgroundColor: "#F7F3EA",
    margin: 0,
    padding: "32px 12px",
    fontFamily: "Montserrat, Inter, Arial, sans-serif",
  },
  container: {
    backgroundColor: "#FFFDF8",
    borderRadius: "16px",
    border: "1px solid #DCD4C4",
    maxWidth: "560px",
    margin: "0 auto",
    overflow: "hidden",
  },
  header: {
    backgroundColor: "#072319",
    padding: "20px 24px",
  },
  brand: {
    color: "#F3EEDF",
    fontSize: "13px",
    fontWeight: 600,
    margin: 0,
  },
  logo: { display: "block", margin: "0 0 6px" },
  sub: {
    color: "#9FB4A6",
    fontSize: "10px",
    margin: "2px 0 0",
  },
  content: { padding: "24px" },
  to: { color: "#16231C", fontSize: "13px", margin: "0 0 6px" },
  title: {
    color: "#0C3325",
    fontFamily: "Georgia, serif",
    fontSize: "22px",
    fontWeight: 500,
    margin: "0 0 10px",
    lineHeight: 1.25,
  },
  text: { color: "#3F4E45", fontSize: "13.5px", lineHeight: 1.65, margin: "0 0 18px" },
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
