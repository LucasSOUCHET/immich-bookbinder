#!/usr/bin/env bash
# Local bookbinder against the fake Immich. Usage: run.sh start|stop|drive [script.cjs]
set -euo pipefail
ROOT=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=${WORK:-${TMPDIR:-/tmp}/bookbinder-run}
APP=${APP_PORT:-3399}
FAKE=${FAKE_PORT:-2399}
PASS=localtest
mkdir -p "$WORK/data"

wait_for() { timeout 60 bash -c "until curl -sf '$1' >/dev/null; do sleep 1; done"; }

case "${1:-}" in
start)
  cd "$ROOT"
  corepack pnpm --filter @bookbinder/web build >"$WORK/web-build.log" 2>&1
  nohup corepack pnpm --filter @bookbinder/server exec tsx src/test/fake-immich.ts \
    --port "$FAKE" --photos 80 --home 40 --party 12 </dev/null >"$WORK/fake.log" 2>&1 &
  # exec + every fd on the log: nothing keeps the caller's stdout open, so `run.sh start | tail` returns.
  (cd apps/server && PORT=$APP HOST=127.0.0.1 DATA_DIR="$WORK/data" SECRET_KEY=$(openssl rand -hex 32) \
    ADMIN_PASSWORD=$PASS WEB_FONTS=false LOG_LEVEL=warn \
    exec nohup corepack pnpm exec tsx src/main.ts) </dev/null >"$WORK/server.log" 2>&1 &
  wait_for "http://127.0.0.1:$APP/api/health"
  curl -sf -c "$WORK/cj" -H 'content-type: application/json' \
    -d "{\"password\":\"$PASS\"}" "http://127.0.0.1:$APP/api/auth/login" >/dev/null
  curl -sf -b "$WORK/cj" -X PUT -H 'content-type: application/json' \
    -d "{\"url\":\"http://127.0.0.1:$FAKE\",\"apiKey\":\"fake-key-123456\"}" \
    "http://127.0.0.1:$APP/api/settings/immich" >/dev/null
  echo "up: http://127.0.0.1:$APP (password $PASS), cookie jar $WORK/cj, logs in $WORK"
  ;;
stop)
  for p in "$APP" "$FAKE"; do lsof -ti:"$p" -sTCP:LISTEN | xargs -r kill; done
  ;;
drive)
  script=$(realpath "${2:-$HERE/drive.cjs}")
  cp "$script" "$WORK/drive.cjs"
  IMG=${BOOKBINDER_IMAGE:-ghcr.io/lucassouchet/immich-bookbinder:latest}
  docker run --rm --network host --user "$(id -u):$(id -g)" -v "$WORK:/w" \
    -e BASE="http://127.0.0.1:$APP" -e OUT=/w -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    --entrypoint sh "$IMG" -c \
    'PW=$(ls -d /app/server/node_modules/.pnpm/playwright-core@*/node_modules/playwright-core | head -1) node /w/drive.cjs'
  echo "screenshots in $WORK"
  ;;
*) echo "usage: $0 start|stop|drive [script.cjs]" >&2; exit 2 ;;
esac
