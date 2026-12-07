import { Body, Button, Container, Head, Heading, Html, Img, Text } from "@react-email/components";
import { LOGO_ALT, LOGO_ON_LIGHT } from "./brand";

export function PasswordResetEmail({ url, email, minutes = 60 }: { url: string; email: string; minutes?: number }) {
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
            Reset your password
          </Heading>
          <Text style={{ color: "#3F4E45", fontSize: "13.5px", lineHeight: 1.6 }}>
            Use the button below to choose a new password for {email}. The link expires in{" "}
            {minutes >= 60 ? `${minutes / 60} hour${minutes > 60 ? "s" : ""}` : `${minutes} minutes`} and
            works once.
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
            Choose a new password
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
            <span style={{ color: "#0C3325" }}>{url}</span>
          </Text>
          <Text style={{ color: "#5E6C63", fontSize: "10.5px", lineHeight: 1.6, marginTop: "22px" }}>
            Didn’t ask for this? Nothing has changed — your current password still works and you can
            ignore this email. The School will never ask you for your password by email, phone or
            message.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
