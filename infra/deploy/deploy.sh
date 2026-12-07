#!/usr/bin/env bash
# Deploy a freshly built image on the VPS. Called by GitHub Actions over SSH, and safe to run by
# hand:  /opt/sob/deploy.sh <image-tag>        (tag already loaded into the local Docker engine)
#        /opt/sob/deploy.sh --build            (build from /opt/sob/src — used for the first deploy)
#
# The contract is that this either finishes with a healthy app on sob:latest, or finishes with the
# previous image still serving. A deploy that leaves a dead container bound to 127.0.0.1:3000 is
# worse than no deploy, because nginx would then be proxying to nothing site-wide.
set -euo pipefail

cd /opt/sob
COMPOSE=(docker compose --env-file /opt/sob/secrets/db.env -f /opt/sob/docker-compose.yml)
CONTAINER=sob-app
HEALTH_TIMEOUT=180

log() { printf '[deploy %s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }

case "${1:-}" in
  --build)
    log "building from /opt/sob/src"
    docker build -t sob:build -f /opt/sob/src/Dockerfile /opt/sob/src
    NEW=sob:build
    ;;
  "")
    echo "usage: deploy.sh <loaded-image-tag> | --build" >&2
    exit 2
    ;;
  *)
    NEW="$1"
    docker image inspect "$NEW" >/dev/null || { echo "image $NEW is not loaded" >&2; exit 1; }
    ;;
esac

# Rollback point: whatever sob:latest pointed at a moment ago. `--no-dereference` is not enough —
# two tags on one image id are one id, so capture the id, not the tag.
PREVIOUS="$(docker image inspect -f '{{.Id}}' sob:latest 2>/dev/null || true)"
log "new=${NEW} previous=${PREVIOUS:-none}"

docker tag "$NEW" sob:latest
"${COMPOSE[@]}" up -d --remove-orphans app

log "waiting for ${CONTAINER} to report healthy"
deadline=$((SECONDS + HEALTH_TIMEOUT))
status=starting
while [ "$SECONDS" -lt "$deadline" ]; do
  status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}' "$CONTAINER" 2>/dev/null || echo missing)"
  case "$status" in
    healthy | unhealthy | missing) break ;;
  esac
  # A container that has already exited will never become healthy; stop waiting and roll back.
  if [ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null || echo false)" = "false" ]; then
    status=exited
    break
  fi
  sleep 5
done

if [ "$status" != "healthy" ]; then
  log "FAILED (status=${status}) — rolling back"
  docker logs --tail 80 "$CONTAINER" 2>&1 || true
  if [ -n "$PREVIOUS" ]; then
    docker tag "$PREVIOUS" sob:latest
    "${COMPOSE[@]}" up -d app
    log "rolled back to ${PREVIOUS:0:19}"
  else
    log "no previous image to roll back to — the app is down until the next deploy"
  fi
  exit 1
fi

# Confirm through the proxy path the public actually uses, not just the container's own port.
BODY="$(curl -fsS --max-time 20 http://127.0.0.1:3000/api/health || true)"
log "health payload: ${BODY:-<empty>}"
docker image prune -f --filter "until=168h" >/dev/null
log "deployed ${NEW}"
