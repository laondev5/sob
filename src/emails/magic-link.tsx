import { Body, Button, Container, Head, Heading, Html, Img, Text } from "@react-email/components";
import { LOGO_ALT, LOGO_ON_LIGHT } from "./brand";

export function MagicLinkEmail({ url, email }: { url: string; email: string }) {
  return (
    <Html>
      <Head />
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
            Your sign-in link
          </Heading>
          <Text style={{ color: "#3F4E45", fontSize: "13.5px", lineHeight: 1.6 }}>
            Use the button below to sign in as {email}. The link expires in 15 minutes and can be
            used once.
          </Text>
          <Button
            href={url}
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
            Sign in to the portal
          </Button>
          <Text style={{ color: "#5E6C63", fontSize: "10.5px", marginTop: "22px" }}>
            If you did not request this, you can ignore the email.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
