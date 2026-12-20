#!/usr/bin/env bash
# Takes the screenshots of the help guides, or compares them with the checked-in images.
#
#   screenshots.sh            compare (what CI runs)
#   screenshots.sh --update   write the images to apps/web/public/help/
#
# The browser runs in the pinned Playwright container, so the pixels are the same on every machine;
# the tests run here and reach the app on localhost through it (`exposeNetwork`).
set -euo pipefail

# Keep the tag in step with `@playwright/test` in pnpm-workspace.yaml; the check below fails when not.
IMAGE='mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199'
PORT=3917
NAME='wegweiser-screenshots-browser'

cd "$(dirname "$0")/.."

installed="$(pnpm exec playwright --version | awk '{print $2}')"
if [[ "$IMAGE" != *":v${installed}-"* ]]; then
	echo "The pinned image does not match Playwright ${installed}: update IMAGE in e2e/scripts/screenshots.sh." >&2
	exit 1
fi

args=(--project=screenshots ${SHOTS_GREP:+--grep "$SHOTS_GREP"})
if [[ "${1:-}" == '--update' ]]; then
	args+=(--update-snapshots)
elif [[ $# -gt 0 ]]; then
	echo "Usage: screenshots.sh [--update]" >&2
	exit 2
fi

# A Compose project of its own with a fresh database: the setup invites the first admin, which
# works only once, and a stack you use for development stays as it is.
export COMPOSE_PROJECT_NAME='wegweiser-screenshots'
down() { docker compose -f ../compose.yaml down -v >/dev/null 2>&1 || true; }

docker rm -f "$NAME" >/dev/null 2>&1 || true
down
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true; down' EXIT

docker run -d --rm --init --ipc=host --name "$NAME" -p "127.0.0.1:${PORT}:${PORT}" "$IMAGE" \
	npx -y "playwright@${installed}" run-server --host 0.0.0.0 --port "$PORT" >/dev/null

# The server prints its address when it is ready.
for _ in $(seq 1 60); do
	if docker logs "$NAME" 2>&1 | grep -q 'Listening on'; then break; fi
	sleep 1
done
docker logs "$NAME" 2>&1 | grep -q 'Listening on' || { docker logs "$NAME" >&2; exit 1; }

SCREENSHOTS_WS="ws://127.0.0.1:${PORT}/" pnpm exec playwright test "${args[@]}"
