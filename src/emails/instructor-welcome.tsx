import { Body, Button, Container, Head, Heading, Html, Img, Preview, Text } from "@react-email/components";
import { LOGO_ALT, LOGO_ON_LIGHT } from "./brand";

/**
 * Sent when the programme office opens an instructor account. Deliberately carries
 * no password: the temporary one is shared by the office, and the workspace asks
 * the instructor to choose their own the first time they sign in.
 */
export function InstructorWelcomeEmail({
  name,
  email,
  signInUrl,
}: {
  name: string;
  email: string;
  signInUrl: string;
}) {
  const firstName = name.trim().split(/\s+/)[0] || name;
  return (
    <Html>
      <Head />
      <Preview>Your instructor account at the School of Biodiversity is ready.</Preview>
      <Body style={{ backgroundColor: "#F7F3EA", padding: "32px 12px", fontFamily: "Arial, sans-serif" }}>
        <Container
          style={{
            backgroundColor: "#FFFDF8",
            border: "1px solid #DCD4C4",
            borderRadius: "16px",
            maxWidth: "520px",
            margin: "0 auto",
            padding: "28px",
          }}
        >
          <Img
            src={LOGO_ON_LIGHT}
            width={168}
            alt={LOGO_ALT}
            style={{ display: "block", margin: "0 0 18px" }}
          />
          <Heading style={{ color: "#0C3325", fontSize: "22px", fontWeight: 500, margin: "14px 0 8px" }}>
            Your instructor account is ready
          </Heading>
          <Text style={{ color: "#3F4E45", fontSize: "13.5px", lineHeight: 1.6 }}>Dear {firstName},</Text>
          <Text style={{ color: "#3F4E45", fontSize: "13.5px", lineHeight: 1.6 }}>
            The programme office has created an instructor account for you at the School of
            Biodiversity. Sign in to the instructor workspace with your email address ({email}) and
            the temporary password the programme office shared with you.
          </Text>
          <Text style={{ color: "#3F4E45", fontSize: "13.5px", lineHeight: 1.6 }}>
            For your security, you will be asked to choose your own password as soon as you sign in.
          </Text>
          <Button
            href={signInUrl}
            style={{
              backgroundColor: "#0C3325",
              borderRadius: "10px",
              color: "#F5F0E3",
              display: "inline-block",
              fontSize: "13px",
              fontWeight: 600,
              marginTop: "10px",
              padding: "11px 20px",
              textDecoration: "none",
            }}
          >
            Open the instructor sign-in
          </Button>
          <Text
            style={{
              color: "#3F4E45",
              fontSize: "12.5px",
              lineHeight: 1.6,
              marginTop: "20px",
              wordBreak: "break-all",
            }}
          >
            If the button does not work, copy this address into your browser:
            <br />
            <span style={{ color: "#0C3325" }}>{signInUrl}</span>
          </Text>
          <Text style={{ color: "#3F4E45", fontSize: "12.5px", lineHeight: 1.6, marginTop: "16px" }}>
            Do not have the temporary password? Open the sign-in page and choose “Reset your
            password” — we will email you a one-time link to set your own.
          </Text>
          <Text style={{ color: "#5E6C63", fontSize: "10.5px", lineHeight: 1.6, marginTop: "22px" }}>
            For your safety, the School will never send your password in an email or ask for it by
            email, phone or message.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
