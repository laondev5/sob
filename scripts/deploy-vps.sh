#!/usr/bin/env bash
# Deploy the current commit to the VPS without GitHub Actions.
#
# The pipeline in .github/workflows/ci-cd.yml is the intended route, but it runs on an account that
# is locked for billing and the owner is not adding a card. Actions on a free plan is not the only
# way to ship: this does the same three things the workflow does — gate on typecheck and tests,
# build with the same --build-arg set, then hand the finished image to /opt/sob/deploy.sh, which is
# the same health-gated, auto-rollback script CI calls. Nothing here weakens that contract: if the
# new container does not report healthy, deploy.sh restores the previous image id.
#
#   scripts/deploy-vps.sh              # gate, build, deploy, verify
#   scripts/deploy-vps.sh --dry-run    # everything except docker build and deploy.sh
#
# Scheduling is not this script's business: the programme reminders come from the Cloudflare Worker
# cron in infra/cron-worker, which is free and has never needed GitHub.
set -euo pipefail

KEY="${SOB_SSH_KEY:-$HOME/.ssh/sob_vps}"
HOST="${SOB_HOST:-77.216.171.32}"
APP_URL="${SOB_URL:-https://schoolofbiodiversity.pigds.org}"
SRC_ROOT="/opt/sob"
DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1

cd "$(dirname "$0")/.."
ssh_cmd() { ssh -i "$KEY" -o ConnectTimeout=15 -o StrictHostKeyChecking=yes "root@$HOST" "$@"; }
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
  echo "  ssh -i $KEY root@$HOST 'docker image prune -f && docker builder prune -f'" >&2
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
say "docker build (on the server, ~5-10 min)"
if [ "$DRY" = "1" ]; then
  echo "  dry run: docker build -t sob:$SHORT --build-arg NEXT_PUBLIC_GIT_SHA=$SHORT … && $SRC_ROOT/deploy.sh sob:$SHORT"
  exit 0
fi
ssh_cmd "cd $DEST && docker build \
  --build-arg NEXT_PUBLIC_APP_URL=$APP_URL \
  --build-arg NEXT_PUBLIC_GIT_SHA=$SHORT \
  --build-arg SENTRY_ORG=schoolofbiodiversity \
  --build-arg SENTRY_PROJECT=sob-server \
  --build-arg SENTRY_RELEASE=$SHA \
  -t sob:$SHORT . < /dev/null"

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
  echo "  ssh -i $KEY root@$HOST 'docker logs --tail 60 sob-app'" >&2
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
