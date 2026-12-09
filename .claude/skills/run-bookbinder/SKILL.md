---
name: run-bookbinder
description: Launch immich-bookbinder locally (server + built web UI) against the fake Immich, log in, connect Immich and drive the UI with Playwright for screenshots. Use to run, start or screenshot the app, or to check a UI change in a real browser.
---

# Run bookbinder locally

Everything below is scripted in `run.sh` next to this file. Node comes from corepack (on this host: `export PATH=$HOME/.hermes/node/bin:$PATH` first).

```bash
S=.claude/skills/run-bookbinder
$S/run.sh start   # builds apps/web, starts fake Immich :2399 + server :3399, logs in, connects Immich
$S/run.sh drive   # runs drive.cjs (year-in-review flow) in the bookbinder image, PNGs in $WORK
$S/run.sh stop    # kills whatever listens on 3399 and 2399
```

`WORK` defaults to `${TMPDIR:-/tmp}/bookbinder-run` (data dir, logs, cookie jar `cj`, screenshots). Ports: `APP_PORT`, `FAKE_PORT`.

## What start does

1. `corepack pnpm --filter @bookbinder/web build`: the server serves `apps/web/dist`, so **rebuild after every UI change** (or use the Vite dev server from `.claude/launch.json`).
2. Fake Immich: `corepack pnpm --filter @bookbinder/server exec tsx src/test/fake-immich.ts --port 2399 --photos 80 --home 40 --party 12`. Data is in 2026: home Austin, a New Orleans trip (Mar 14–15), a Lisbon/Porto/Pinhão trip (May 12–18), and Sam's birthday party at home on Jan 11 (12 photos; Sam's Immich birth date is Jan 11, so a book with Sam as a key person gets a birthday chapter). People: Kevin (`person-kevin`) and Sam (`person-sam`). Any API key of 10+ characters is accepted.
3. Server, from `apps/server`: `PORT=3399 HOST=127.0.0.1 DATA_DIR=<work>/data SECRET_KEY=$(openssl rand -hex 32) ADMIN_PASSWORD=localtest WEB_FONTS=false LOG_LEVEL=warn corepack pnpm exec tsx src/main.ts`.
4. Wait on `GET /api/health`, `POST /api/auth/login {"password":"localtest"}` with a cookie jar, then `PUT /api/settings/immich {"url":"http://127.0.0.1:2399","apiKey":"fake-key-123456"}`.

API checks with the jar: `curl -b $WORK/cj http://127.0.0.1:3399/api/books`.

## Driving the browser

Host Chromium does not work here: the `playwright` package wants a different headless-shell build than the cache holds, and the host lacks `libnspr4`. The bookbinder image ships Chromium for PDF rendering, so `drive` runs the script inside it with `--network host` and `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`, resolving `playwright-core` from the image's pnpm store into `PW`. Override the image with `BOOKBINDER_IMAGE`.

Write another flow by copying `drive.cjs`: `require(process.env.PW).chromium`, log in with `page.request.post(BASE + '/api/auth/login', …)` (the cookie lands in the context), save screenshots to `OUT`, screenshot `fail.png` in the catch. Then `run.sh drive path/to/flow.cjs`. **Look at the screenshots.**

README screenshots: `run.sh drive .claude/skills/run-bookbinder/screenshots.cjs` on a fresh data dir (`rm -rf $WORK/data` before `start`), then copy `new-book`, `review`, `book` and `editor` PNGs to `docs/screenshots/`.

## Gotchas

- SPA routes: the wizard is `/new` (`/books/new` renders "Book not found"); review is `/books/<id>/review`, editor `/books/<id>`.
- Selection runs are async. The "Trips" group shows "No trip found" until the gather ends, so wait for an `Include …` checkbox, not the group, and scope title edits to the group (home chapters also have `Title of …` inputs).
- The harness blocks a bare `sleep`; use until-loops like `wait_for` in `run.sh`.
- `stop` before `start` if a previous run left the ports busy.
