import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { magicLink } from "better-auth/plugins";
import { getDbSync, getMongoClient } from "@/lib/db/client";
import { sendEmail } from "@/lib/email/send";
import { MagicLinkEmail } from "@/emails/magic-link";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * In development the app is reachable on whatever port `next dev` settled on,
 * while `baseURL` is a fixed string. Better Auth compares the request Origin
 * against that one origin, so signing in from `127.0.0.1:3005` when `baseURL`
 * says `localhost:3000` returns a bare 403 INVALID_ORIGIN — a failure with no
 * message in the UI, which reads as "wrong password".
 *
 * Only loopback hosts are admitted, and only outside production: a page on the
 * public internet still cannot forge an origin that resolves to 127.0.0.1, so
 * the CSRF check keeps its teeth. Production relies on `BETTER_AUTH_URL` alone.
 */
async function devLoopbackOrigin(request?: Request): Promise<string[]> {
  if (process.env.NODE_ENV === "production" || !request) return [];
  const header = request.headers.get("origin") || request.headers.get("referer");
  if (!header) return [];
  try {
    const url = new URL(header);
    if (!LOOPBACK_HOSTS.has(url.hostname)) return [];
    return [url.port ? `${url.protocol}//${url.hostname}:${url.port}` : `${url.protocol}//${url.hostname}`];
  } catch {
    return [];
  }
}

export const auth = betterAuth({
  appName: "PIGD School of Biodiversity",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: devLoopbackOrigin,
  database: mongodbAdapter(getDbSync(), { client: getMongoClient() }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    minPasswordLength: 10,
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "student",
        input: false,
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 14,
    updateAge: 60 * 60 * 24,
  },
  plugins: [
    magicLink({
      expiresIn: 60 * 15,
      sendMagicLink: async ({ email, url }) => {
        await sendEmail({
          to: email,
          subject: "Your sign-in link — PIGD School of Biodiversity",
          template: "magic_link",
          react: MagicLinkEmail({ url, email }),
        });
      },
    }),
  ],
});
