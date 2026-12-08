import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

/**
 * A news cover becomes a remote URL the moment `R2_PUBLIC_URL` is set, and
 * `next/image` refuses to render any host that is not listed here. The failure
 * is a blank frame and a console warning rather than an error page, so without
 * this the images simply disappear on the deployment that has a CDN.
 */
function publicImageHosts() {
  const raw = process.env.R2_PUBLIC_URL?.trim();
  if (!raw) return [];
  try {
    const url = new URL(raw);
    return [
      {
        protocol: url.protocol === "http:" ? ("http" as const) : ("https" as const),
        hostname: url.hostname,
      },
    ];
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["mongodb"],
  poweredByHeader: false,
  images: { remotePatterns: publicImageHosts() },
  // Next 16.5 blocks cross-origin requests to dev resources (/_next/hmr and the
  // chunk graph) unless the host is listed. We bind to 0.0.0.0 and reach the
  // server as both `localhost` and `127.0.0.1`, so without this the second host
  // silently loads a fully rendered page that never hydrates.
  //
  // The LAN address is here so a phone on the same Wi-Fi can be shown the dev
  // server. It is a dev-only allowlist, but it is still this machine's address —
  // a different network means a different value, not a working page.
  allowedDevOrigins: ["localhost", "127.0.0.1", "192.168.28.73"],
};

/**
 * Source maps are what turn a `2711:12` stack frame back into a file and a line,
 * and uploading them is a build-time job that needs an auth token. With no token
 * in the environment — every laptop, and CI before it is given one — the plugin
 * is switched off outright instead of failing the build at the very end.
 *
 * `telemetry: false` stops the bundler plugin reporting this build to Sentry;
 * nothing else here depends on it.
 *
 * Client source maps are deleted after upload, which is the SDK default and the
 * right call for us: the deploy artifact is a `standalone` server, and maps
 * inside it would be readable by anyone who gets a shell on the VPS.
 */
const sentryToken = process.env.SENTRY_AUTH_TOKEN;

/**
 * A release is what lets an issue point back at the deploy and the commits that introduced it.
 * The plugin's own default is to read `git HEAD`, which yields nothing here because this checkout
 * is not a repository — so the value has to arrive from the build environment. CI knows the SHA;
 * a build with neither stays unnamed rather than inventing a version that matches no artifact.
 */
const sentryRelease = process.env.SENTRY_RELEASE ?? process.env.GITHUB_SHA;

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: sentryToken,
  release: sentryRelease ? { name: sentryRelease } : undefined,
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: sentryToken ? undefined : { disable: true },
});
