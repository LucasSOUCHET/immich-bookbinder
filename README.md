# immich-bookbinder

> **Fork.** This is a maintained fork of [kcb064/immich-bookbinder](https://github.com/kcb064/immich-bookbinder) (idle since 2026-09). It merges [tvonessen](https://github.com/tvonessen/immich-bookbinder)'s work (German localisation, similarity, editor page reordering, Lulu spine table), the dependency updates from [gymnae](https://github.com/gymnae/immich-bookbinder) (plus their "captioned photos only" rule), the Immich 3.4.2 client spec, and adds year-in-review books ([R1 spec](docs/milestones/retrospective.md)). Image: `ghcr.io/lucassouchet/immich-bookbinder`. Fixes useful upstream are offered back as pull requests.
> Turn an [Immich](https://immich.app) library into printed photo books. immich-bookbinder runs next to your Immich server, picks the photos worth printing, lays them out on real page templates, renders print-ready PDFs with Chromium, publishes a web viewer you can share, and orders hardcover copies through the Lulu Print API. One container, one language (TypeScript), no cloud services except the printer you choose.

> **Status: usable (M7 done, M8 in progress: German localization, smarter similarity, template customization).** You can connect Immich; start a book from an album, a detected trip (dates plus places), chosen people, a saved pet or a smart search; have every photo scored and de-duplicated; review why each one is in or out (and overrule it), with chapters by place and a per-person filter; get a chronological automatic layout with chapter opener spreads, face-aware crops and a wrap-around cover; tweak it in the editor (swap, remove, reorder, captions, chapter titles, templates) or design any page and the cover by hand (drag, resize and rotate photos, adjust each photo's crop by moving and zooming the picture inside its box, add text boxes, snap to trim, safety and other slots, nudge with the keyboard, undo/redo) while the automatic layout keeps its hands off those pages; check print readiness (page count, resolution, safety, cover, spine); download proof, 300 ppi print and cover PDFs (the cover sized by Lulu's own dimensions when connected); share the book through a public link (optional expiry, password and PDF download) that shows it as spreads without exposing Immich; and order hardcover copies from Lulu (several books in one parcel if you like): the app publishes the PDFs for Lulu to fetch, runs Lulu's file validation, quotes the live price with shipping options, creates the print job (sandbox or production) and follows it to shipped with tracking links, by polling or through Lulu's webhook, while payment stays on lulu.com. Every book ends on a colophon page with a QR code to its share link; chapter openers can carry an offline map of the chapter's photos; three themes with per-book paper, ink/caption/accent colours, caption and frame tweaks, an adjustable page count and a spine background (photo, solid or semi-transparent) on the cover; German or English for the UI and, independently, for the printed book (chapter titles, date ranges, captions, colophon); ntfy, Gotify or webhook notifications when renders finish, orders move or a selection fails; and, if you bring an Anthropic API key, Claude writes captions, chapter titles and a foreword and picks the best frame of each burst from thumbnails only (see [docs/ai.md](docs/ai.md)).

## Screenshots

Taken against the bundled fake Immich server: the photos are generated test images and the people are made up.

| New book | Review picks |
|---|---|
| ![New book wizard, year in review with key people](docs/screenshots/new-book.png) | ![Review page: chapters, scores and the reason each photo is in or out](docs/screenshots/review.png) |
| **Book** | **Editor** |
| ![Book page: spreads, print readiness and the cover](docs/screenshots/book.png) | ![Page editor: spread, page thumbnails and unplaced photos](docs/screenshots/editor.png) |

## What it does

- **Sources.** Start a book from an album; from a trip (the wizard scans your geotagged timeline for runs of days away from home and suggests them, or you set the dates and places yourself); from people (every photo showing any of the chosen named faces); from a pet (a smart search plus example photos saved under People & pets); or from a free-text CLIP smart search.
- **Scoring and de-duplication.** Every candidate is scored for sharpness, exposure, people and a simple aesthetic proxy; bursts and near-duplicates collapse to the best frame using Immich's duplicate groups and a perceptual hash; the picker spreads the book across days and gives every chapter a highlight budget, so a 3,600-photo trip still fits the page target. Every in/out decision is explained on the review page and reversible with one click. Details in [docs/selection.md](docs/selection.md). Same-scene detection uses a second hash (dHash) and the picker penalises picking two photos of the same motif; the review page has a large preview and a one-click reset of all manual decisions.
- **Chapters and layout.** Places from Immich's reverse geocoding (city, then region, then a GPS cluster, then country) become chapters; each opens on a spread with a full-bleed hero and a title page carrying the place and dates. Chronological pagination fills the rest from a template library in the warm editorial style: off-white paper, serif titles, big place-and-date typography, magazine grids. Face boxes from Immich set each photo's focal point so nobody is cropped out. Swap, caption, retitle and reorder afterwards.
- **Print-ready PDFs.** Chromium's print engine produces interior and cover PDFs with bleed, gutter safety, embedded fonts and 300 ppi images, using Lulu format presets (8.5 in square by default, plus letter, A4, 9x7 and 7.5 in square) or a borderless home-print preset.
- **Shareable web viewer.** A tokenised public link shows the finished book as spreads, with optional expiry, password and PDF download. Immich itself is never exposed.
- **Ordering.** Quote, validate and place a hardcover order with Lulu from inside the app, one or several books per parcel; payment stays on lulu.com. Lulu's status webhook keeps orders current, and print jobs placed elsewhere can be imported.
- **Optional extras.** A colophon with a QR code to the share link, offline chapter maps, a third theme with per-book paper/caption/frame overrides, ntfy/Gotify/webhook notifications, and Claude-written captions, chapter titles, forewords and best-of-burst picks with your own API key (thumbnails only, every job priced; [docs/ai.md](docs/ai.md)).

## Quick start (Dockge)

Requirements: Docker with Compose, an Immich server (4.x, 3.x still works; the client is generated against 4.0.0), and a way to reach the app from a browser. Ordering from Lulu additionally needs the app reachable from the internet over HTTPS (for example through a Cloudflare Tunnel) so Lulu can download the PDFs.

1. In Dockge, create a new stack called `immich-bookbinder` and paste [`docker/compose.yaml`](docker/compose.yaml).
2. In the stack's `.env` panel, paste [`docker/.env.example`](docker/.env.example). Set `SECRET_KEY` (`openssl rand -hex 32`), `ADMIN_PASSWORD`, `PUBLIC_URL` and `TZ`.
3. Make sure the container can reach Immich. The compose file joins the external network `immich_default`; check yours with `docker network ls` and edit the `name:` if it differs, or delete the `networks:` blocks and use the NAS IP instead.
4. Deploy, then open `http://<nas>:3080` and log in with the admin password.
5. In Immich, create an API key (Account Settings -> API Keys -> New API Key) with the permissions listed in [docs/immich-setup.md](docs/immich-setup.md).
6. In the app's Settings, enter the Immich URL (`http://immich_server:2283` when sharing the network) and the key, then press **Test connection**. It reports the server version, your user, library counts and a per-permission check.

Full instructions, Cloudflare Tunnel and Access notes, backups and updates: [docs/deploy-dockge.md](docs/deploy-dockge.md).

## Hardening (optional)

The image already runs as an unprivileged user (uid 1000). If you want to go further, these settings lock the container down without breaking renders. Add them to the `bookbinder` service in your compose file:

```yaml
    read_only: true                 # nothing outside /data and the tmpfs mounts below can be written
    tmpfs:
      - /tmp:size=512m,mode=1777                      # Chromium profiles and render scratch
      - /home/bookbinder:size=64m,uid=1000,gid=1000   # Chromium and fontconfig caches under $HOME
    cap_drop: [ALL]                 # the app needs no Linux capabilities
    security_opt: [no-new-privileges:true]
    # Instead of `ipc: host`, give Chromium its own shared memory so the container
    # does not share the host's IPC namespace:
    shm_size: 1gb
    deploy:
      resources:
        limits:
          memory: 2G
          pids: 512                 # bounds a runaway Chromium
```

Remove `ipc: host` and `mem_limit` when you use this block (`shm_size` and `deploy.resources.limits.memory` replace them). If a render fails after this change, check the container log for `EROFS` or `ENOSPC`: a path that needs to be writable, or a tmpfs that is too small.

## Roadmap

| Milestone                | Scope                                                                                                                                                                                                                                                                                                                                                                                      | Status |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| D0 design                | App UI and book template canvases; decisions in `docs/design.md`                                                                                                                                                                                                                                                                                                                           | done   |
| M0 scaffold              | pnpm workspace, Fastify + Vite, SQLite via drizzle, admin login, Immich connection test, Dockerfile, compose, CI, first GHCR image                                                                                                                                                                                                                                                         | done   |
| M1 album to PDF          | Album source, chronological auto-pagination on the template library, page editor (swap, remove, reorder, template, caption, undo), Chromium proof and print PDFs                                                                                                                                                                                                                           | done   |
| M2 selection engine      | Scoring (sharpness, exposure, aesthetic proxy, people), near-duplicate collapse, diversity picking, explainable in/out review page, alternates, weight presets                                                                                                                                                                                                                             | done   |
| M3 trips, places, people | Chapters from Immich place metadata (city/region/country) with geo clustering as fallback, trip suggestions from date + place gaps, per-chapter highlight budgets so a 3,600-photo trip still fits the page target, chapter openers (place, dates), person filters, face-aware crops                                                                                                       | done   |
| M4 print-ready + viewer  | Vendor presets, bleed/trim/spine, cover PDF, 300 ppi checks, public token viewer ([spec](docs/milestones/M4.md))                                                                                                                                                                                                                                                                           | done   |
| M5 Lulu ordering         | Sandbox flow end to end, cost quote, public PDF URLs, order tracking ([spec](docs/milestones/M5.md))                                                                                                                                                                                                                                                                                       | done   |
| M6 designer              | Free-form slots, text boxes, snapping, undo/redo, keyboard navigation, cover designer ([spec](docs/milestones/M6.md))                                                                                                                                                                                                                                                                      | done   |
| M7 optional AI + polish  | Claude captions/titles/best-of-burst (opt-in, bring your own key, thumbnails only), pet as smart query, themes, map pages, QR colophon, notifications, plus the items earlier milestones deferred: tray drag-and-drop, multi-selection, rotation snapping, cover safety check, Lulu webhooks, order import, several books per order, auto preview on share ([spec](docs/milestones/M7.md)) | done   |
| R1 year in review (fork) | "2026 in review" books: key and secondary people, trips as chapters, home time by season or month, birthdays, Christmas and busy days as chapters, trip landscapes, editable titles, dates and inclusion that survive re-runs ([spec](docs/milestones/retrospective.md), [how it works](docs/selection.md#year-in-review-r1))                                                              | done   |

## Design

The design canvases are the visual spec; decisions and page geometry are recorded in [docs/design.md](docs/design.md). Their source lives in this repository, generated by `design/gen.mjs`:

- App UI (dashboard, new-book wizard, selection review, editor, viewer, order flow): [design/app-ui/](design/app-ui/)
- Book templates at real trim size (cover spread, chapter opener, interior templates, both styles): [design/book-templates/](design/book-templates/)

Print geometry and PDF rules: [docs/print-specs.md](docs/print-specs.md). How photos are scored, de-duplicated and picked: [docs/selection.md](docs/selection.md). Lulu account and SKU notes: [docs/lulu-setup.md](docs/lulu-setup.md). Privacy and data flow (what is stored, every outbound destination, no telemetry): [docs/privacy.md](docs/privacy.md).

## Development

Node 22 or newer. pnpm is pinned in `package.json` and provided by corepack, so `corepack pnpm` works without installing pnpm.

```sh
corepack enable
pnpm install
pnpm generate:immich     # Immich client types from specs/immich-openapi.json (gitignored output)
pnpm dev                 # Fastify on :3080 and Vite dev server in parallel
pnpm check                # lint, typecheck, test, build: the same gate CI runs
```

Root scripts call `corepack pnpm` internally, so they also work where `pnpm` itself is not on PATH. Milestone specs for the remaining roadmap rows live in [docs/milestones/](docs/milestones/README.md).

Layout: `apps/server` (Fastify, drizzle/SQLite, render queue, Immich and Lulu clients, Playwright renderer), `apps/web` (React + Vite: admin UI and editor), `packages/shared` (zod schemas and API DTOs), `packages/layout` (templates, pagination, crop math), `packages/pages` (React page components shared by the editor and the PDF renderer), `packages/scoring` (photo scoring and de-duplication), `docker/`, `docs/`, `specs/` (vendored OpenAPI specs).

Rendering needs Playwright's Chromium headless shell. The Docker image installs it; for local development run it once:

```sh
corepack pnpm --filter @bookbinder/server exec playwright install chromium-headless-shell
```

No Immich at hand? A small stand-in with generated photos serves everything the app calls:

```sh
corepack pnpm --filter @bookbinder/server exec tsx src/test/fake-immich.ts --port 2283 --photos 80 --home 40
```

The same goes for Lulu (`src/test/fake-lulu.ts`, then `LULU_BASE_URL`) and Claude (`src/test/fake-claude.ts`, then `AI_BASE_URL`).

Then point Settings at `http://127.0.0.1:2283` with any API key of ten or more characters. The stand-in holds a May 2026 trip through four Portuguese towns (in albums, most photos geotagged) plus `--home` photos at home and a weekend away, so trip detection, chapters and people all have something to find.

Server environment variables (all read at startup):

| Variable                                  | Purpose                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `PORT`, `HOST`                            | Listen address (image default `3080`, `0.0.0.0`)                                                                         |
| `DATA_DIR`                                | SQLite, caches, renders, exports (image default `/data`)                                                                 |
| `SECRET_KEY`                              | Encrypts stored credentials and signs sessions; `openssl rand -hex 32`                                                   |
| `ADMIN_PASSWORD` or `ADMIN_PASSWORD_HASH` | Admin login; plain text or argon2 PHC string                                                                             |
| `PUBLIC_URL`                              | External HTTPS base URL for share links, the colophon QR code, notification links, Lulu PDF downloads and Lulu's webhook |
| `TRUST_CF_ACCESS`                         | `true` to accept Cloudflare Access identity headers as admin login                                                       |
| `TRUST_PROXY`                             | Whose `X-Forwarded-For` to believe for per-IP rate limits: `true` (default), `false`, or proxy IPs/CIDRs                 |
| `LOG_LEVEL`                               | pino level, default `info`                                                                                               |
| `WEB_DIST`                                | Built web UI directory (image default `/app/web`)                                                                        |
| `LULU_BASE_URL`, `AI_BASE_URL`            | Development only: point the Lulu client / the Anthropic SDK at the fakes in `apps/server/src/test/`                      |

Build the image locally with `docker build -f docker/Dockerfile -t immich-bookbinder .`.

## Why not fork immich-book

[ch1bo/immich-book](https://github.com/ch1bo/immich-book) proved the idea (album -> justified layout -> react-pdf) and deserves credit for it. This project needs things that do not fit that codebase: automatic selection and scoring, date/place/people sources, Chromium-based print rendering with bleed and embedded fonts, a shared viewer, ordering, and a container. Its use of Immich's own `@immich/justified-layout-wasm` is carried over for the contact-sheet template.

## License

AGPL-3.0-only. See [LICENSE](LICENSE). Contributions are welcome under the same terms; see [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).
