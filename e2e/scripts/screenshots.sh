#!/usr/bin/env bash
# Takes the screenshots of the help guides, or compares them with the checked-in images.
#
#   screenshots.sh            compare (what CI runs)
#   screenshots.sh --update   write the images to apps/web/public/help/
#
# The browser runs in the pinned Playwright container, always as linux/amd64 like on CI (slower on a
# Mac with Apple silicon), so the pixels are the same on every machine. The tests run here and reach
# the app on localhost through it (`exposeNetwork`).
set -euo pipefail

# The image of `@playwright/test`'s version, pinned by the digest of its linux/amd64 manifest (not of
# the multi-platform index, so a Mac pulls the same bytes as CI). Keep both values in step with
# `@playwright/test` in pnpm-workspace.yaml; the check below fails when the version is not.
IMAGE_VERSION='1.66.1'
IMAGE='mcr.microsoft.com/playwright@sha256:6e4815b5ff11cda4a541946976a4d75be8ad3aa034198628327e1e251067d79e'
PORT=3917
NAME='wegweiser-screenshots-browser'

cd "$(dirname "$0")/.."

installed="$(pnpm exec playwright --version | awk '{print $2}')"
if [[ "$IMAGE_VERSION" != "$installed" ]]; then
	echo "The pinned image is for Playwright ${IMAGE_VERSION}, not ${installed}: update IMAGE_VERSION and IMAGE in e2e/scripts/screenshots.sh." >&2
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

docker run -d --rm --init --ipc=host --platform linux/amd64 --name "$NAME" -p "127.0.0.1:${PORT}:${PORT}" "$IMAGE" \
	npx -y "playwright@${installed}" run-server --host 0.0.0.0 --port "$PORT" >/dev/null

# The server prints its address when it is ready.
for _ in $(seq 1 60); do
	if docker logs "$NAME" 2>&1 | grep -q 'Listening on'; then break; fi
	sleep 1
done
docker logs "$NAME" 2>&1 | grep -q 'Listening on' || { docker logs "$NAME" >&2; exit 1; }

SCREENSHOTS_WS="ws://127.0.0.1:${PORT}/" pnpm exec playwright test "${args[@]}"
