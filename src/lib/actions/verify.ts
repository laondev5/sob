"use server";

import { headers } from "next/headers";
import { actionClient, fail, succeeded } from "@/lib/action-client";
import { limit } from "@/lib/rate-limit";
import { verifyCertificate } from "@/lib/services/certificates";
import { looksLikeSerial, verifyLookupSchema } from "@/lib/validation/verify";

function ipSeed() {
  return headers()
    .then((h) => h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local")
    .catch(() => "local");
}

/**
 * The anonymous lookup behind /verify. It is rate-limited per connection because
 * serials are short and sequential — an unthrottled endpoint here is a way to
 * walk the register and list every graduate the school has ever issued.
 */
export const checkCertificateAction = actionClient
  .inputSchema(verifyLookupSchema)
  .action(async ({ parsedInput }) => {
    const rate = await limit(`verify:ip:${await ipSeed()}`, 10, "5 m");
    if (!rate.ok) {
      return fail(
        "rate_limited",
        "Too many checks from this connection. Wait a few minutes and try again.",
      );
    }

    const code = parsedInput.code.trim();
    let result;
    try {
      result = await verifyCertificate(
        looksLikeSerial(code) ? { serial: code.toUpperCase() } : { token: code },
      );
    } catch (error) {
      console.error("[verify] lookup failed", error);
      return fail("storage", "The register is unavailable right now. Please try again shortly.");
    }

    if (!result.valid) {
      // One sentence for "no such record", "revoked" and "blank": the page must
      // never confirm that a serial exists but the token did not, or it becomes
      // an oracle over the certificate collection.
      return fail(
        "invalid",
        "We could not match that reference to a certificate on our register. Check the characters " +
          "exactly as printed, including the slashes. If it still fails, the programme office can " +
          "confirm an award by email.",
      );
    }

    return succeeded({
      found: true as const,
      certificate: {
        serial: result.serial,
        holderName: result.holderName,
        programme: result.programme,
        award: result.award,
        issuedAt: result.issuedAt.toISOString(),
        cohortName: result.cohortName,
        verifyHref: `/verify/${encodeURIComponent(code)}`,
      },
    });
  });
