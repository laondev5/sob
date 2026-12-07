import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { magicLink } from "better-auth/plugins";
import { getDbSync, getMongoClient } from "@/lib/db/client";
import { sendEmail } from "@/lib/email/send";
import { MagicLinkEmail } from "@/emails/magic-link";
import { PasswordResetEmail } from "@/emails/password-reset";
import { RESET_TOKEN_TTL_SECONDS } from "@/lib/validation/auth";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** The origin baked into every link this config emails out. */
const BASE_URL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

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
  baseURL: BASE_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: devLoopbackOrigin,
  database: mongodbAdapter(getDbSync(), { client: getMongoClient() }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    minPasswordLength: 10,
    resetPasswordTokenExpiresIn: RESET_TOKEN_TTL_SECONDS,
    /**
     * Without this, Better Auth swaps the hash and leaves every existing session
     * alive — so a student who resets because a shared laptop is signed in as them
     * would find the other person still in their portal. The library's own default
     * is off, so the reset form cannot claim otherwise until it is on here.
     */
    revokeSessionsOnPasswordReset: true,
    /**
     * The library builds its own `url` for this — `/api/auth/reset-password/<token>`,
     * which then redirects to a `callbackURL` carrying the token again. Every other
     * token link in this app (`/activate?token=`) points straight at a page we own,
     * so the reset link does the same: one hop, and the token never travels through
     * a redirect we wrote.
     */
    sendResetPassword: async ({ user, token }) => {
      await sendEmail({
        to: user.email,
        userId: user.id,
        subject: "Reset your password — PIGD School of Biodiversity",
        template: "password_reset",
        payload: { requestedAt: new Date().toISOString() },
        react: PasswordResetEmail({
          url: `${BASE_URL}/reset-password?token=${token}`,
          email: user.email,
          minutes: Math.round(RESET_TOKEN_TTL_SECONDS / 60),
        }),
      });
    },
  },
  /**
   * Better Auth's own limiter defaults to 100 requests per 10 s, in process memory,
   * and is switched off outside production. Only one endpoint here needs tightening:
   * a password reset sends an email, so without a rule it is a mail bomb anyone on
   * the internet can ring. Sign-in deliberately stays on the general limit — a whole
   * cohort arriving from one campus IP is normal, and a tight per-address ceiling
   * would lock the class out of their own portal.
   *
   * `client-ip` is safe as a bucket because `sob-proxy-headers.conf` overwrites
   * `X-Forwarded-For` with `$remote_addr`; a visitor cannot choose which bucket lands
   * in their own headers.
   */
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
    customRules: {
      "/request-password-reset": { window: 600, max: 5 },
    },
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
