# syntax=docker/dockerfile:1

# Production image for the School of Biodiversity platform.
#
# `output: "standalone"` in next.config.ts makes Next trace exactly the files the server
# imports, so the runtime stage ships no node_modules install and no source. Two consequences
# this Dockerfile has to respect:
#
#   1. `public/` and `.next/static` are NOT in the standalone output. Next expects a CDN to
#      serve them; here the Node server does, so both are copied by hand.
#   2. NEXT_PUBLIC_* values are inlined into the client bundle at BUILD time. Setting them only
#      in the container environment produces a bundle whose links point at whatever was in the
#      build environment — for this app, every email link and news cover URL. They are ARGs here
#      and must also be passed at runtime for the server side of the same code.

FROM node:24-slim AS deps
WORKDIR /app
# ca-certificates: Resend, Cloudflare R2, Upstash and the OpenAI-compatible endpoint are all
# TLS, and a missing bundle fails them in a way that looks like a network outage.
RUN apt-get update -qq \
  && apt-get install -y -qq --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# Pinned to the version that wrote pnpm-lock.yaml. corepack's "latest" would resolve a different
# major against a lockfile v9 and fail the frozen install.
RUN npm install -g pnpm@10.20.0
# mongodb-memory-server's postinstall downloads a mongod binary to run the test suite. It is a
# devDependency, so it is present here, and the build has no use for it: ~100MB and one more
# network dependency (fastdl.mongodb.org) in front of every image build.
ENV MONGOMS_DISABLE_POSTINSTALL=1

COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
  pnpm fetch
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
  pnpm install --frozen-lockfile --offline

FROM node:24-slim AS build
WORKDIR /app
RUN apt-get update -qq \
  && apt-get install -y -qq --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@10.20.0
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG NEXT_PUBLIC_APP_URL=https://schoolofbiodiversity.pigds.org
ARG NEXT_PUBLIC_SENTRY_DSN=
ARG NEXT_PUBLIC_GIT_SHA=dev
# Org, project and release are not secrets (they appear in Sentry's own URLs), but next.config.ts
# reads all three from the build environment, so they have to be ARGs rather than mounted.
ARG SENTRY_ORG=schoolofbiodiversity
# sob-web, not sob-server: only client bundles are uploaded, and the build deletes those maps
# afterwards. Server source maps stay on disk and symbolicate at runtime.
ARG SENTRY_PROJECT=sob-web
ARG SENTRY_RELEASE=
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_GIT_SHA=$NEXT_PUBLIC_GIT_SHA \
    SENTRY_ORG=$SENTRY_ORG \
    SENTRY_PROJECT=$SENTRY_PROJECT \
    SENTRY_RELEASE=$SENTRY_RELEASE \
    NEXT_TELEMETRY_DISABLED=1 \
    CI=1

# `pnpm build` does two jobs: compile, and upload source maps so a browser stack in Sentry names a
# file and a line instead of `2711:12`. The second needs an auth token, and a token must never
# become a layer of a portable image — so it arrives as a BuildKit secret, visible only to this one
# RUN, never as an ARG. No token, no upload: next.config.ts switches the plugin off rather than
# failing the build, which is what keeps a laptop or a fork able to build.
RUN --mount=type=secret,id=sentry_token,required=false \
    if [ -f /run/secrets/sentry_token ]; then \
      export SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_token)"; \
    fi; \
    pnpm build

FROM node:24-slim AS runner
WORKDIR /app
# HOSTNAME is load-bearing, not cosmetic: the generated standalone server.js does
# `const hostname = process.env.HOSTNAME || '0.0.0.0'` and passes it to server.listen. If it were
# left unset the server would still bind everywhere, but anything in the environment that sets
# HOSTNAME — a container runtime, a shell, a CI exporter — silently rebinds it to one interface,
# which shows up as a healthy-looking container whose own healthcheck and the nginx upstream both
# time out. Set explicitly so there is nothing to override.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs --shell /usr/sbin/nologin nextjs

COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/public ./public

# Unprivileged: a container escape from a process running as root would otherwise land on the
# host as root, and this box also runs the database.
USER nextjs
EXPOSE 3000

# Compose overrides this with a curl-free check; kept so `docker run` alone is still probeable.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
