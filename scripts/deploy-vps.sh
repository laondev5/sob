#!/usr/bin/env bash
# Deploy the current commit to the VPS. This is the pipeline.
#
# .github/workflows/ci-cd.yml carries the same recipe for a GitHub runner, but the account is locked
# for billing, the owner is not adding a card, and the workflow's only trigger is now workflow_dispatch
# — so a push here deploys nothing by design. Nothing about the contract is weaker for that: gate on
# typecheck and tests, build with the same --build-arg set, then hand the finished image to
# /opt/sob/deploy.sh, which is the same health-gated, auto-rollback script CI would call. If the new
# container does not report healthy, deploy.sh restores the previous image id.
#
#   scripts/deploy-vps.sh              # gate, build, deploy, verify
#   scripts/deploy-vps.sh --dry-run    # everything except docker build and deploy.sh
#
# Runs as root by default because ci-gate allows exactly two command shapes and this script needs four
# (mkdir, tar -x, docker build, rm). Set SOB_SSH_USER=sob-deploy once the gate covers them.
#
# Scheduling is not this script's business: the programme reminders come from the Cloudflare Worker
# cron in infra/cron-worker, which is free and has never needed GitHub.
set -euo pipefail

KEY="${SOB_SSH_KEY:-$HOME/.ssh/sob_vps}"
HOST="${SOB_HOST:-77.216.171.32}"
SSH_USER="${SOB_SSH_USER:-root}"
APP_URL="${SOB_URL:-https://schoolofbiodiversity.pigds.org}"
SRC_ROOT="/opt/sob"
DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1

cd "$(dirname "$0")/.."
ssh_cmd() { ssh -i "$KEY" -o ConnectTimeout=15 -o StrictHostKeyChecking=yes "$SSH_USER@$HOST" "$@"; }
say() { printf '\n▶ %s\n' "$*"; }

# ── 1. What would be shipped has to be a commit ────────────────────────────────────────
# `git archive HEAD` is the transport precisely so an uncommitted edit cannot ride along in an image
# that is labelled with a SHA it does not contain.
say "checking the tree"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
SHA="$(git rev-parse HEAD)"
SHORT="${SHA:0:7}"
DIRTY="$(git status --porcelain)"
if [ -n "$DIRTY" ]; then
  echo "✗ working tree is not clean — HEAD ($SHORT) is not what you are looking at:" >&2
  printf '%s\n' "$DIRTY" | head -10 >&2
  echo "  commit it (or git stash -u) and re-run." >&2
  exit 1
fi
echo "  $BRANCH @ $SHORT — clean"

# ── 2. The gate CI would have run ──────────────────────────────────────────────────────
say "typecheck"
npx tsc --noEmit -p tsconfig.json
say "unit tests"
npx vitest run --reporter=dot | tail -4

# ── 3. Space on the box, because a full disk mid-build breaks the site ──────────────────
say "checking the server"
FREE_GB="$(ssh_cmd "df -BG --output=avail / | tail -1 | tr -dc '0-9'")"
echo "  root filesystem has ${FREE_GB}G free"
if [ "${FREE_GB:-0}" -lt 3 ]; then
  echo "✗ under 3G free: docker build can fill the disk and take nginx with it. Prune first:" >&2
  echo "  ssh -i $KEY $SSH_USER@$HOST 'docker image prune -f && docker builder prune -f'" >&2
  exit 1
fi
ssh_cmd "test -x $SRC_ROOT/deploy.sh && test -f $SRC_ROOT/docker-compose.yml" \
  || { echo "✗ $SRC_ROOT/deploy.sh or docker-compose.yml is missing — wrong host?" >&2; exit 1; }
PREVIOUS="$(ssh_cmd "docker image inspect -f '{{.Id}}' sob:latest 2>/dev/null || echo none")"
echo "  rollback point: ${PREVIOUS:0:19}"

# ── 4. Ship the source into a directory named for the SHA ───────────────────────────────
# Not /opt/sob/src: overwriting that in place would destroy the tree the running image was built from,
# and a build that fails halfway leaves a half-copied source. A sibling directory is cheap and honest.
say "uploading $SHORT"
DEST="$SRC_ROOT/src-$SHORT"
[ "$DRY" = "1" ] || { git archive --format=tar HEAD | ssh_cmd "mkdir -p $DEST && tar -x -C $DEST"; }
echo "  → $DEST"

# ── 5. Build on the box, with the same args ci-cd.yml passes ────────────────────────────
# A laptop has no repository secrets, so the build inputs come from the environment first and
# .env.local second. Both are gitignored; neither is copied into the image.
env_or_file() { # $1 = value already exported, $2 = key name in .env.local
  if [ -n "${1:-}" ]; then printf '%s' "$1"; return 0; fi
  { [ -f .env.local ] && grep -m1 "^$2=" .env.local | cut -d= -f2- | tr -d '\r'; } || true
}
# NEXT_PUBLIC_SENTRY_DSN is compiled into the client bundle. Build without it and the browser SDK is
# inert in production no matter what the container env says — the value is public by design, which is
# exactly why the workflow could pass it as a plain --build-arg.
DSN_WEB="$(env_or_file "${NEXT_PUBLIC_SENTRY_DSN:-}" NEXT_PUBLIC_SENTRY_DSN)"
ORG="$(env_or_file "${SENTRY_ORG:-}" SENTRY_ORG)"; ORG="${ORG:-schoolofbiodiversity}"
# The uploads project is sob-web: only client bundles are uploaded, and the server has its own DSN.
PROJ="$(env_or_file "${SENTRY_PROJECT:-}" SENTRY_PROJECT)"; PROJ="${PROJ:-sob-web}"
# The token is the opposite of the DSN. It never becomes a build ARG, which would be recorded in the
# image config and readable in `docker history` on the box forever. It is piped over stdin and read
# into the remote shell's environment, so it appears in no `ps` output and no shell history, and
# BuildKit hands it only to the RUN that mounts it.
TOKEN="$(env_or_file "${SENTRY_AUTH_TOKEN:-}" SENTRY_AUTH_TOKEN)"
SECRET_ARG=""
if [ -n "$TOKEN" ]; then
  SECRET_ARG="--secret id=sentry_token,env=SENTRY_AUTH_TOKEN"
  echo "  source maps will be uploaded to $ORG/$PROJ"
else
  echo "  no SENTRY_AUTH_TOKEN: building without source-map upload"
fi

say "docker build (on the server, ~5-10 min)"
# Options and tags only — the build context is appended by each call site, because on a box with the
# containerd/buildx backend `docker build` takes exactly one positional argument and a second "." is
# refused outright.
BUILD_ARGS="--build-arg NEXT_PUBLIC_APP_URL=$APP_URL \
  --build-arg NEXT_PUBLIC_SENTRY_DSN=$DSN_WEB \
  --build-arg NEXT_PUBLIC_GIT_SHA=$SHORT \
  --build-arg SENTRY_ORG=$ORG \
  --build-arg SENTRY_PROJECT=$PROJ \
  --build-arg SENTRY_RELEASE=$SHA \
  $SECRET_ARG \
  -t sob:$SHORT"
if [ "$DRY" = "1" ]; then
  echo "  dry run: docker build $BUILD_ARGS . && $SRC_ROOT/deploy.sh sob:$SHORT"
  exit 0
fi
if [ -n "$TOKEN" ]; then
  printf '%s\n' "$TOKEN" | ssh_cmd "cd $DEST && read -r SENTRY_AUTH_TOKEN && export SENTRY_AUTH_TOKEN && docker build $BUILD_ARGS ."
else
  ssh_cmd "cd $DEST && docker build $BUILD_ARGS . < /dev/null"
fi

# ── 6. Hand it to the same script CI hands it to ───────────────────────────────────────
say "deploy.sh sob:$SHORT"
ssh_cmd "$SRC_ROOT/deploy.sh sob:$SHORT"

# ── 7. Read it back from outside, over the real TLS listener ────────────────────────────
say "verifying $APP_URL"
sleep 5
HEALTH="$(curl -s --noproxy '*' --max-time 20 "$APP_URL/api/health" || true)"
echo "  /api/health: $HEALTH"
ok() { printf '%s' "$HEALTH" | grep -q "$1"; }
if ! ok "\"ok\":true" || ! ok '"db":"up"' || ! ok "\"version\":\"$SHORT\""; then
  echo "✗ health did not come back reporting $SHORT — check:" >&2
  echo "  ssh -i $KEY $SSH_USER@$HOST 'docker logs --tail 60 sob-app'" >&2
  exit 1
fi
echo "  ok:true, db:up, version:$SHORT"
printf '  /portal  : %s\n' "$(curl -s --noproxy '*' -o /dev/null -w '%{http_code} -> %{redirect_url}' --max-time 20 "$APP_URL/portal")"
printf '  /apply   : %s\n' "$(curl -s --noproxy '*' -o /dev/null -w '%{http_code} -> %{redirect_url}' --max-time 20 "$APP_URL/apply")"
printf '  /api/google/connect: %s\n' "$(curl -s --noproxy '*' -o /dev/null -w '%{redirect_url}' --max-time 20 "$APP_URL/api/google/connect")"
echo "  (want /portal 307 to /sign-in, and a connect redirect on $APP_URL — never 0.0.0.0)"

# ── 8. Leave one old tree behind, not thirty ────────────────────────────────────────────
ssh_cmd "ls -1dt $SRC_ROOT/src-* 2>/dev/null | tail -n +3 | xargs -r rm -rf"
echo
echo "✓ deployed $SHORT. Rollback by hand if you need it: $SRC_ROOT/deploy.sh <previous image id>"
echo "  previous image was ${PREVIOUS:0:19}…  (docker images sob lists them)"
