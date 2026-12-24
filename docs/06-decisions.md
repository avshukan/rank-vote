# Decisions

## Repository

### Monorepo

Status:

- accepted

Reason:

- simpler MVP development
- shared documentation
- easier CI/CD
- easier type sharing
- easier future expansion

---

## Applications

Initial applications:

- apps/web
- apps/api

Possible future applications:

- apps/mobile

---

## Frontend

Initial stack:

- React
- TypeScript
- Vite
- Tailwind CSS

Reason:

- fast MVP development
- large ecosystem
- good AI tooling support
- Tailwind CSS: utility-first, no design system dependency, fast to iterate in MVP
- shadcn/ui and a full component library are deferred; plain Tailwind is sufficient for MVP

---

## Backend

Initial stack:

- Node.js
- TypeScript
- NestJS
- Prisma

Reason:

- existing experience
- shared language across frontend/backend
- good ecosystem
- NestJS provides structured architecture aligned with layered backend design
- Prisma provides type-safe database access and easy migrations

---

## Package Manager

### pnpm

Status:

- accepted

Reason:

- efficient disk usage via symlinked node_modules
- native monorepo workspace support (`pnpm workspaces`)
- faster installs than npm
- stricter dependency resolution (avoids phantom dependencies)

---

## Monorepo Tool

### pnpm Workspaces

Status:

- accepted

Reason:

- sufficient for MVP without extra tooling overhead
- native to pnpm; no additional dependency required
- Turborepo can be added later if build orchestration becomes a bottleneck

---

## Toolchain Versions

### One ESLint and TypeScript major from a guarded pnpm catalog

Status:

- accepted for backlog ID-25; implementation pending

Chosen:

- every workspace package lints with ESLint 10 and compiles with TypeScript 6.0
- a dev tool that two or more workspace packages declare takes its version from
  the default `catalog` in `pnpm-workspace.yaml` and is declared as `catalog:`:
  today `@eslint/js`, `eslint`, `typescript`, `typescript-eslint`, `prettier`,
  `@types/node`, `globals` and `vitest`. A tool joins the catalog when a second
  package starts using it
- a `node:test` under `scripts/` fails CI when a manifest declares a cataloged
  tool any other way. pnpm keeps its default catalog mode: `pnpm add` of a
  cataloged tool already writes `catalog:`, and a dependency of a single
  package stays out of the catalog
- TypeScript 6.0 deprecations are fixed in configuration, never silenced with
  `ignoreDeprecations`

Reason:

- the split came from the Phase 0 generators: the Vite template gave `apps/web`
  ESLint 10 and TypeScript 6, the Nest scaffold gave `apps/api` ESLint 9 and
  TypeScript 5. ESLint 9 reached end of life on 2026-08-06
- TypeScript 6.0 is the newest line the toolchain runs: `typescript-eslint`
  (including the API's type-aware rules), `ts-jest` and `@nestjs/cli` need the
  compiler's JavaScript API, which the TypeScript 7 package no longer exports
  from its main entry. Moving to 7 is Issue #128
- generators write their own versions, so the next package — an outside client
  such as a bot or a mobile app (backlog ID-22) — would bring its own majors.
  `pnpm install` accepts an out-of-catalog specifier with only a peer warning,
  so only a test catches a generated or hand-edited manifest
- fixing the deprecations now is the preparation TypeScript documents for 7.0

Rejected:

- moving `apps/web` back to ESLint 9 and TypeScript 5.9: an end-of-life linter
- ESLint 10 alone, with TypeScript left split: two compilers with different
  `strict` and `types` defaults, to save four configuration lines
- aligning the specifiers by hand: nothing keeps them aligned
- cataloging only the four lint packages: `prettier`, `@types/node`, `globals`
  and `vitest` could still drift
- `catalogMode: strict`, which makes `pnpm add` refuse an out-of-catalog
  version: it also moves every newly added dependency into the catalog, even
  one that a single package uses. `prefer` does the same and still writes an
  out-of-catalog version

---

## Shared Package Build

### Dual CommonJS + ESM output from `packages/shared`

Status:

- accepted

Chosen:

- `packages/shared` compiles twice — CommonJS to `dist/`, ESM to `dist/esm/` —
  and its `exports` map routes `require` (the NestJS API) and `import` (Vite and
  the browser) to the matching half
- `dist/esm/package.json` carries `{"type":"module"}`, so Node reads that
  subtree as ESM rather than as CommonJS
- `packages/shared/src/dist-exports.test.ts` pins both halves down

Reason:

- Vite does not pre-bundle **linked** workspace packages, so a CommonJS-only
  `dist` reached the browser raw, every named import threw, and `#root` stayed
  empty under `pnpm dev` (backlog #21)
- the break was dev-server-only — `vite build` was always fine, because Rollup
  converts CommonJS itself — so neither the gate nor `make web` could catch it,
  which is why the guard is a test rather than the `verify-app` ritual
- the `require` condition still points at the artifacts that already existed,
  so the API resolves exactly what it resolved before

Rejected:

- `optimizeDeps.include` in `vite.config.ts` — a one-liner that does clear the
  blank page, but Vite then never re-optimizes the linked dep, so rebuilding
  `shared` in watch mode left the dev server serving **stale code with no
  warning** (measured: `MAX_OPTIONS` changed to `9` on disk while the server
  kept serving `10` across a full page reload). `pnpm dev` runs `shared` in
  watch mode precisely so its edits flow through, and silent staleness is a
  worse failure than the loud one it would replace
- a single ESM-only build — the API is CommonJS and `require`s the package

---

## Deployment

MVP deployment targets:

| App        | Platform                     | Notes                  |
| ---------- | ---------------------------- | ---------------------- |
| `apps/web` | Docker image (nginx, static) | separately scalable    |
| `apps/api` | Docker image (Node.js)       | separately scalable    |
| Database   | PostgreSQL container         | on the application VPS |

Notes:

- no Kubernetes, no Redis in MVP

### First production release on the shared VPS

Status:

- accepted; implemented by backlog #29 and deployed as `v0.1.0` on 2026-09-19

Chosen:

- deploy from `/opt/apps/rank-vote` on the existing Ubuntu DigitalOcean VPS
  (`pet-projects-1`, `165.22.91.190`) with the fixed Compose project name
  `rank-vote-prod`
- keep the existing Caddy Compose project at `/opt/infrastructure/caddy` as the
  TLS terminator and public reverse proxy; it routes the `/api/v1` prefix to API
  and every other path to web for `https://rankvote.avshukan.com`
- connect web to Caddy through the existing external `web` network, API to Caddy
  through the dedicated external `rank-vote-api-proxy` network, and
  PostgreSQL/migrate/API through the internal `rank-vote-prod-db` network
- publish no Ranking Vote host ports and trust exactly one proxy hop only after
  the Caddy-only API boundary is verified; run exactly one API process
- store PostgreSQL in the explicitly named external volume
  `rank_vote_prod_postgres_data`; use database `rank_vote_prod` and one
  non-superuser owner/runtime/migration role, `rank_vote_app`
- keep production configuration in root-only `/etc/rank-vote/prod.env`, with
  explicit values and no development fallbacks
- build web/API images on the VPS from one validated full commit SHA and tag
  them with that SHA; record current and previous SHA, image tags and immutable
  image IDs for release identification and recovery
- accept brief downtime: build first, stop web/API, leave PostgreSQL running,
  apply migrations once, then start and verify one API plus web
- prepare an Unreleased changelog entry in the implementation PR; cut annotated
  tag `v0.1.0` only after the first public deployment passes smoke verification

Reason:

- one origin keeps the browser, CORS and TLS contracts small while the existing
  Caddy can route the API prefix independently from static web traffic
- separate proxy networks let Ranking Vote coexist with other Compose projects
  without making the trusted API reachable to every container on the shared
  `web` network
- a stable checkout, Compose identity and external named volume prevent a path
  or project-name change from silently selecting empty PostgreSQL storage
- building on the VPS avoids introducing a registry or CD pipeline for the
  first pet-project release, while the SHA plus immutable image IDs still make
  the running artifact identifiable
- stopping the old API before migration avoids requiring every schema change to
  remain compatible with two application versions; bounded downtime is
  acceptable at current scale

Consequences:

- the existing Caddy remains outside the Ranking Vote lifecycle and must be
  validated/reloaded without disrupting its other sites
- application rollback is allowed only when the previous image is compatible
  with the schema already applied; database rollback is never automatic
- #35 implements graceful `SIGTERM` handling and must merge before #29 starts; the
  `containers` CI job must be required by the `protect-main` ruleset before the
  #29 implementation PR merges
- after the first release, #28 immediately proves offsite logical backup and
  restore; monitoring, automated backups and multi-replica limiter state remain
  #33, #32 and #34 respectively

Implementation uses Python standard-library validation/state helpers, a kernel
file lock, sequential builds from `git archive`, atomic manifest replacement,
and PostgreSQL's first-initialization SQL hook. Prisma's schema engine is
downloaded into the API image during build so the one-shot migration can run on
the internal database network without internet access. The Caddy snippet and
validate/reload command preserve the independently managed proxy lifecycle.
See `docs/production.md`, which holds the production contract and links the
host and public evidence for `v0.1.0`.

Rejected for the first release:

- separate frontend/API domains — they add DNS, TLS and cross-origin state with
  no current benefit
- exposing API or PostgreSQL on host ports — it breaks the proxy trust and
  database isolation boundaries
- putting API on the shared `web` network — other pet-project containers would
  become part of its trusted network boundary
- per-SHA checkout directories, an image registry, a CD pipeline,
  zero-downtime deployment and automatic database rollback — each adds
  operational machinery that the first single-host deployment does not need

### Tag-triggered releases

Status:

- accepted; implemented by backlog ID-42. The first release through the
  workflow, `v0.2.0`, completed successfully and supplied the production
  evidence recorded for ID-42

Chosen:

- a release stays an explicit owner decision. The manual `Prepare release`
  workflow takes a version and opens a pull request that adds its
  `CHANGELOG.md` entry with a summary of the merged changes; the owner reviews
  and merges it, then pushes an annotated `vX.Y.Z` tag on exactly that merge
  commit. Merging to `main` never deploys
- a preparation is bound to the exact `main` commit it drafted from: the entry
  records it, and validation requires the release-prep merge commit to sit
  directly on it with only the changelog changed. Anything merged in between
  needs Prepare release again; the release still deploys exactly the tagged
  commit
- release tags are immutable, enforced by a `v*` tag ruleset. A failed release
  may be retried only with the same tag on the same SHA; a code change needs a
  new patch release
- the tag starts a release workflow. On a GitHub-hosted runner it validates the
  tag, its commit and the existing successful `main` push CI run of that exact
  SHA, then waits for one approval in the `production` Environment before
  anything touches production
- after approval the runner connects over SSH with a dedicated key that the VPS
  restricts to a forced command. A root-owned wrapper outside the checkout
  validates the tag and SHA, then runs a new non-interactive action of the
  existing production CLI, which reuses `release.deploy`
- for an ordinary release, verified means the deterministic checks the tooling
  already runs, plus a read of the previous release's smoke poll. The release is
  verified when `current.env` is promoted with its tag. The operator checks of
  the first deployment stay in the interactive `make prod-deploy`, for first
  deployment, host, firewall, Caddy, proxy-trust and infrastructure changes and
  break-glass recovery
- the candidate must descend from the verified current release. The
  already-current tag and SHA is a no-op, and going back is only possible with
  `make prod-rollback`
- after a verified deployment, a separate job requests a backlog sweep through
  `backlog-sweep.yml` with the release tag and full SHA
- the VPS holds no GitHub credential: `check_source` reads the same public API
  endpoints without authentication. As a transition, the first tagged release
  may still run while the old GitHub CLI login is on the VPS; the VPS-local
  login is removed immediately after that release. Global GitHub CLI OAuth
  revocation is separate security cleanup tracked by ID-44

Reason:

- a tag names one exact commit and records the owner's intent, while `main`
  keeps receiving production-ready merges that are not meant for users yet
- tagging the reviewed release-prep merge commit keeps the changelog the owner
  reviewed identical to the released code
- the Environment approval is the single human decision before production
  changes, and it also gates the SSH key: no job can read the key before
  approval
- a GitHub-hosted runner with a forced-command key adds the smallest trusted
  surface: a stolen key can only release an owner-created tag on a reviewed,
  CI-green `main` commit. A self-hosted runner on the shared VPS would accept
  jobs from any workflow of a public repository that targets it, with
  root-equivalent Docker access
- a release cannot change the firewall, Caddy, published ports or the proxy
  boundary, and `make prod-smoke` already proves the release code against the
  reviewed Caddy route in CI. Repeating the operator checklist on every release
  would add a human step without adding evidence
- the GitHub CLI login found on the VPS carries the `repo` and `workflow`
  scopes, enough to push to every repository of the owner and to approve a
  pending production deployment, while the checks need only public data
- after the first tagged release, removing that login from the VPS closes the
  production-host exposure. Revoking the shared GitHub CLI OAuth authorization
  would also sign development environments out, so the owner split that global
  cleanup into ID-44 on 2026-10-15 instead of blocking ID-42

Consequences:

- every release needs a `Prepare release` pull request. Changes merged after it
  need a new preparation before they can be released, and feature pull requests
  do not edit the changelog
- a `main` commit whose push CI run was cancelled by a later merge cannot be
  released until that run is re-run; the cancellation policy of `ci.yml` is
  unchanged
- the owner sets up the Environment, the deploy key, the wrapper, the pinned
  host key and the tag ruleset once, and removes the VPS-local GitHub CLI login
  immediately after the first tagged release. Revoking the global GitHub CLI
  OAuth authorization is deferred to ID-44
- GitHub Actions logs are public, so a release reports only a curated status;
  diagnostics stay in root-only `deploy-state`
- rollback stays owner-operated; neither the database nor the application is
  rolled back automatically

Rejected:

- deploying on every merge to `main`
- a self-hosted runner on the VPS, which widens the trusted surface on a shared
  host, and a VPS agent polling GitHub, which needs a GitHub write credential on
  the VPS
- checking CI only in the workflow and trusting that on the VPS — a stolen
  deploy key could then release a commit whose `main` CI failed
- a fine-grained read-only token on the VPS — a credential to rotate, for data
  that is public
- re-running CI in the release workflow — it duplicates both jobs and is still
  not the `main` push run that the release contract names
- tagging a `main` commit later than the reviewed preparation, moving or
  recreating a tag, and a permanent `Unreleased` changelog section
- a GitHub Release page, an image registry and zero-downtime deployment — no
  current need

---

## Containerization

### Docker, separate images per app

Status:

- accepted

Chosen:

- one image per app (`web`: nginx serving the static build; `api`: Node.js),
  orchestrated with `docker-compose`
- backlog #17 introduced the repository-root `docker-compose.yml` with a
  PostgreSQL service only, plus `make db-up` as the standard local entry point
- backlog #27 added the `web` and `api` images and services before the first
  deploy
- CI supplies PostgreSQL independently and may use its native service mechanism
  instead of the local-development Compose file
- #27 introduced multi-stage builds from the repository-root context. Build
  stages and the API runtime use Node 22 Alpine plus the repository's pinned
  pnpm version; the web runtime is nginx Alpine. Maintained explicit image tags
  are selected during implementation rather than using `latest`
- a root `.dockerignore` keeps host `node_modules`, build output, Git metadata
  and local `.env` files out of the build context, so an image never carries
  host artifacts or secrets
- nginx gives Vite's content-hashed `/assets/` long-lived immutable caching and
  everything else, `index.html` included, `no-cache`, so a new deployment is
  picked up; other paths fall back to `index.html` for client-side routes
- the web Docker build requires `VITE_API_URL` and Vite embeds it into the static
  bundle. Compose supplies the local-development URL; #29 supplies the
  production value when building the production image. Runtime templating and
  an nginx API proxy are not introduced
- the API image contains both its production runtime and the Prisma CLI/schema/
  migrations needed for a one-shot `migrate` Compose service. The job runs
  `prisma migrate deploy` after PostgreSQL is healthy; API startup waits for the
  job to succeed instead of running migrations in every API entrypoint
- #27 added a minimal public `GET /api/v1/health` operational liveness endpoint.
  It returns `{ "status": "ok" }`, does not query dependencies and is not a
  product endpoint or a readiness guarantee. Dependency-aware health, external
  monitoring and alerting remain #33
- the extended Compose file is a complete local container stack: nginx is
  published on host port `5173`, the API on `3000`, and #17's PostgreSQL port
  `5432` remains available to host-native development. #29 owns production port
  exposure, networking, TLS and secrets

Reason:

- separate images give **independent scaling** of web and api
- the PostgreSQL migration needs a repeatable local database before application
  containers are justified; the database-only Compose stage provides it
- `pnpm dev` remains enough for the applications during local development, so
  their images wait until the structure is settled
- the same database engine runs in development and production
- build-time web configuration is explicit, so a production bundle cannot
  silently inherit the source-code localhost fallback
- a single migration job avoids startup races when the API is scaled and makes
  a clean Compose database usable without importing #29's release ritual
- a process-only liveness signal is sufficient for container startup in #27;
  deeper operational monitoring stays independently scoped

Rejected:

- single combined image (api also serving the frontend) — simpler to operate but
  couples web and api scaling, which contradicts the scaling goal
- runtime substitution of `VITE_API_URL` — adds an nginx startup/template path
  for a value Vite already models at build time
- nginx proxying `/api/v1` to the API — changes the established browser-to-API
  and CORS topology without a current need
- running `prisma migrate deploy` in every API entrypoint — couples migrations
  to replica startup and creates avoidable concurrency

### In-memory rate limiting for the first deployment

Status:

- implemented by backlog #31

Chosen:

- limit anonymous writes by framework-derived client IP, with separate fixed
  60-minute buckets for poll creation (5 requests) and ballot submission (300
  requests across all polls)
- count invalid attempts; do not extend a window when returning `429`
- keep counters in API-process memory and deploy one API replica initially;
  restarts may clear counters
- distrust forwarding headers by default. #31 makes an exact proxy-hop count
  configurable; #29 may set one trusted hop only after direct API access is
  blocked
- return the existing Nest error shape with `429` and mandatory `Retry-After`;
  do not add rate-limit metadata headers or a shared error DTO
- add no rate-limit UI: the create and ballot forms show the API's message
  through their existing inline error and retry, keeping what the user entered

Reason:

- groups often share a public IP in offices, classrooms, events and homes, so
  300 ballots per hour avoids an undue false-positive risk while still stopping
  simple automated abuse
- poll creation has much lower legitimate volume and can use the stricter limit
- process-local state adds no new persistence or service before the first
  deployment and matches its single-replica topology
- an explicit proxy trust boundary prevents clients from selecting arbitrary
  limiter keys through forwarding headers

Deferred:

- #29 owns the production reverse proxy, direct-access firewalling and runtime
  hop-count value
- #34 replaces process-local counters before horizontal API scaling
- limiter metrics and alerting have no backlog item until a need appears; the
  ID-33 readiness took them out of production monitoring

Rejected for #31:

- PostgreSQL or Redis-backed counters — unnecessary infrastructure for the
  single-replica first deployment
- trusting forwarding headers unconditionally — clients could bypass limits by
  choosing their apparent address
- one shared write bucket — poll creation and group voting have materially
  different legitimate traffic profiles

---

## Storage

### PostgreSQL + Prisma

Status:

- accepted (supersedes the earlier SQLite decision below)

Chosen:

- PostgreSQL as the database, accessed via Prisma
- migrated before the first deploy while there was no production data

Reason:

- SQLite is a single-writer file → it cannot back multiple `api` replicas, which
  breaks the independent-scaling goal (see Containerization / Deployment)
- the cheapest moment to migrate a stateful DB is with **zero data**; migrating
  later under live data is a separate, risky project
- Prisma keeps the swap small: change `provider`, regenerate migrations

### SQLite + Prisma (superseded)

Status:

- superseded by PostgreSQL

Reason (historical):

- zero-ops setup for the initial MVP
- full TypeScript type safety via Prisma
- was chosen for easy future migration to PostgreSQL — that future is now

See `docs/10-storage.md` for schema details.

---

## Database Hosting

### Self-hosted PostgreSQL on the application VPS

Status:

- accepted (supersedes the Neon decision below)

Chosen:

- run PostgreSQL in Docker on the same DigitalOcean VPS as the application
- store database data in persistent storage / a Docker volume whose lifecycle
  is independent of the PostgreSQL container
- establish offsite recovery in stages: first a manual backup copied outside
  the VPS and DigitalOcean, then automated backups to independent object storage

Reason:

- minimizing recurring cost is the priority at the current, early stage
- sharing the application VPS avoids the cost of a managed database or a
  dedicated database VPS
- persistent storage keeps data across routine container replacement or
  recreation
- an offsite copy preserves a recovery path even after complete loss of the VPS,
  the DigitalOcean account, or DigitalOcean infrastructure

Consequences:

- the project owns PostgreSQL operations, including backup, restore, upgrades,
  monitoring, and recovery testing
- the application and database share a failure domain; persistent storage does
  not replace backups, and backups provide recovery rather than high availability
- the first production deployment is followed immediately by a manual
  `pg_dump`-style offsite copy and a restore drill (#28)
- once that recovery path is proven, scheduled backups move to independent
  object storage outside DigitalOcean (#32); see
  [Automated offsite backups to Cloudflare R2](#automated-offsite-backups-to-cloudflare-r2)

Evolution:

1. self-host PostgreSQL on the application VPS and prove manual offsite
   backup/restore immediately after the first deployment
2. automate scheduled offsite backups to independent object storage
3. when reliability requirements justify the cost, migrate to managed
   PostgreSQL from a provider separate from application hosting; keep
   independent backups

Rejected:

- a separate PostgreSQL VPS now — additional cost and operational complexity are
  not justified at the current scale
- multi-provider replication now — additional cost and complexity are not
  justified at the current scale

### Automated offsite backups to Cloudflare R2

Status:

- accepted for backlog #32 (Stage 2 of the staged backup plan); implementation
  pending

Chosen:

- store backups in one private Cloudflare R2 bucket in the owner's existing
  Cloudflare account, outside DigitalOcean
- rely on R2's built-in encryption at rest, without client-side encryption
- give the VPS only an `Object Read & Write` token scoped to that bucket and
  keep admin-level Cloudflare credentials off the VPS
- make every object immutable for 30 days with an R2 Bucket Lock and delete it
  after 90 days with a lifecycle rule
- once a day (RPO 24 hours), a systemd timer on the VPS host creates a
  custom-format `pg_dump -Fc` through `docker exec` in the running production
  `postgres` container and uploads it with `rclone` from an image pinned by
  digest
- alert the owner by email through Healthchecks.io when a backup fails or a
  scheduled run is missed
- run a manual restore drill from R2 every six months and after relevant
  events, and document a production recovery path; target RTO is 24 hours,
  best effort

Reason:

- R2 needs no new account, because the domain's DNS already uses Cloudflare,
  and the current data volume fits its free tier while staying independent of
  DigitalOcean
- the dump holds no accounts or personal data, so provider-side encryption is
  sufficient; a client-side key would add a secret whose loss makes every
  backup unusable
- deletion protection does not depend on token permissions: the Bucket Lock
  stops a compromised VPS from deleting or overwriting recent backups, and
  changing lock rules requires bucket-configuration rights the VPS token lacks
- the production database network has no internet egress, so the host rather
  than a Compose service performs the upload
- the custom-format dump repeats the path #28 already proved and can be
  validated with `pg_restore --list` before upload
- an external dead-man's switch also catches a timer that never fires or a host
  that is down

Consequences:

- backups and the domain's DNS share one Cloudflare account, which must be
  protected accordingly; the live data stays on DigitalOcean
- Healthchecks.io becomes part of operations, and the VPS keeps R2 and
  Healthchecks.io credentials separately from `prod.env`
- if backups stop, the owner is alerted before the lifecycle rule expires the
  last copy
- recovery stays owner-operated; production backups are not restored
  automatically on a schedule

Rejected:

- Backblaze B2 or AWS S3 — each needs a new account, and AWS is the heaviest to
  set up for a pet project
- client-side `age` encryption — a key-custody failure mode for
  low-sensitivity data
- a GitHub Actions freshness check — the public repository disables scheduled
  workflows after 60 days without activity, and the workflow would need an R2
  read token
- a plain-SQL dump — no `pg_restore --list` validation, and it departs from the
  proven #28 path
- an in-house S3 upload in Python — custom request-signing code instead of a
  proven tool

### Neon (managed PostgreSQL, superseded)

Status:

- superseded by self-hosted PostgreSQL on the application VPS

Reason (historical):

- managed operations and scale-to-zero suited a low-traffic early deployment
- a plain managed PostgreSQL service avoided an unused BaaS layer

Why superseded:

- minimizing recurring cost now takes precedence; managed PostgreSQL remains the
  planned next stage when reliability requirements grow

---

## Duplicate Vote Protection

### localStorage

Status:

- accepted

Reason:

- client-side only, no server state required
- simpler than cookies
- acceptable soft protection for anonymous MVP

Implementation: store voted poll IDs in `localStorage` key `voted_poll_ids`.

---

## MVP Principles

- minimal feature set
- fast delivery
- anonymous usage
- no authentication

---

## Voting Model

The system separates:

- ballot format
- counting method

Reason:

- allows multiple counting strategies
- supports future extensibility

---

## Ballot Format

Initial supported format:

- STRICT_RANKING

Future possible formats:

- RANKING_WITH_TIES
- PARTIAL_RANKING
- PAIRWISE

---

## Counting Methods

Initial supported method:

- BORDA

Future possible methods:

- IRV
- CONDORCET
- SCHULZE
- RANKED_PAIRS

---

## Mobile Strategy

Initial strategy:

- responsive web app
- possible PWA support later

Native mobile app is deferred.

### Mobile layout from 320 CSS px

Status:

- implemented by backlog ID-6; later items cite this as the ID-6 mobile
  contract

Chosen:

- every page works at every width from 320 CSS px upward; narrower widths are
  not supported. At 1280 px a page keeps its desktop structure, the centred
  `max-w-xl` column
- no page scrolls sideways or renders zoomed out, and no text or control is
  clipped, truncated or pushed off-screen
- poll titles, option text and winner text wrap inside their column, even a
  single unbroken token such as a pasted URL. Wrapping does not rely on a text
  length limit
- single-line fields stay inside the viewport and scroll their own text; a
  share link stays copyable with Copy
- a results table stays a table, with no horizontally scrolling container: its
  text column wraps, and position labels (`1-2`) and scores never split across
  lines
- every interactive control is at least 24×24 CSS px (WCAG 2.2 AA)
- on touch, a swipe over a ballot row scrolls the page and a press and hold
  starts a drag ("Touch drag after a press and hold"); ↑/↓ remain the
  alternative, and a tap on them never starts a drag
- Chromium mobile and touch emulation is the required check
  (`docs/11-testing-strategy.md`, Mobile layout). A spot check on a real iOS
  Safari and Android Chrome phone is recommended, not required: emulation
  cannot show iOS long-press text selection

Rejected for ID-6:

- a card layout for results, and a visual redesign, which is ID-45

---

## Frontend Routing

### react-router-dom

Status:

- accepted

Reason:

- de-facto standard for React SPAs
- v7 supports file-based routing for future upgrade path
- required for `/`, `/poll/:id`, `/poll/:id/results` routes

---

## Drag-and-Drop

### @dnd-kit/core

Status:

- accepted

Reason:

- lightweight, accessible, React-native
- no jQuery or external DOM dependency
- required for the ranked-ballot UI (drag & drop ranking)

### Touch drag after a press and hold

Status:

- implemented by backlog ID-6

Chosen:

- one sensor per input instead of one pointer sensor: a mouse drag starts after
  8 px of movement, a touch drag after a 250 ms press and hold that moves less
  than 5 px, and the keyboard sensor is unchanged
- the option text stays the drag activator, with `touch-action: manipulation`
  instead of `none`; the ↑/↓ buttons remain the alternative to dragging
- **Updated 2026-10-26 (ID-47):** the row being dragged, with a mouse, by touch
  or with the keyboard, is drawn above every other row and keeps its
  translucent `opacity-60 shadow-lg` look, so the rows beneath show through it.
  A cancel ends that look at once; while the row returns to its place, it stays
  above the resting rows but below a drag started meanwhile. dnd-kit's
  `DragOverlay` is not used: it would rework the drag rendering tuned for touch

Reason:

- a long ballot is taller than a phone screen, so a swipe over a row has to
  scroll the page. A swipe leaves the 5 px tolerance before the hold ends, which
  cancels the drag and leaves the gesture to the browser
- with one pointer sensor, `touch-action: none` on the text was the only way to
  stop the browser scrolling mid-drag, and it turned every swipe there into a
  drag

Rejected for ID-6:

- a drag handle — the owner kept dragging by the row text
- ↑/↓ as the only touch control — the owner kept touch drag

---

## Agent Instructions

### Single canonical AGENTS.md

Status:

- accepted

Chosen:

- one canonical `AGENTS.md` at the repo root (open standard; read natively by
  Codex, Copilot coding agent, and Copilot code review)
- `CLAUDE.md` is a one-line `@AGENTS.md` import shim for Claude Code

Rejected:

- per-tool instruction files (`.github/copilot-instructions.md`, standalone
  `CLAUDE.md`) — duplicated content drifts
- symlink instead of import shim — poor Windows/portability story

See `docs/12-ai-first.md` for the wider AI-first strategy.

---

## Backlog

### Backlog-as-code

Status:

- accepted

Chosen:

- `docs/backlog.md` is the single source of truth for work items
- GitHub Issues are the raw idea inbox, not the backlog store
- a PR completing an item updates `docs/backlog.md` in the same PR (part of DoD)

Rejected:

- GitHub Issues/Projects as the backlog store — moves the source of truth out
  of the repository and drifts from the docs

### Automatic issue triage recommendation

Status:

- accepted

Chosen:

- GitHub Agentic Workflows (`.github/workflows/issue-triage.md`) with the
  Copilot engine
- the agent is read-only; its only write is one safe `add-comment` on the
  triggering Issue or, for a manual dispatch, on the selected Issue. The
  workflow configuration fixes that target; the agent cannot choose another
- default trigger roles, so only eligible Issues (opened by someone with write
  access) are triaged automatically
- recommend-only: the owner decides, and backlog promotion stays a separate step
- **Updated 2026-11-05 (ID-49):** manual triage dispatch, `workflow_dispatch`
  with a required `issue_number`, triages an existing Issue. Eligible is an open
  Issue of this repository whose author now has write, maintain or admin access
  and that has no recommendation yet, as `findTriageComments` in
  `scripts/backlog-promotion.mjs` defines one (decision A). Anyone allowed to
  run workflows may dispatch; there is no owner-only gate (decision B). A
  deterministic guard, `scripts/issue-triage-eligibility.mjs`, checks this in
  gh-aw's pre-activation job on both triggers before Copilot runs, and one
  concurrency queue per Issue serializes automatic and manual runs. A manual
  run hands the agent the Issue's current text through gh-aw's own sanitizer.
  Manual runs keep the per-run AI-credit caps, but gh-aw skips its daily
  per-workflow AI-credit guardrail for every `workflow_dispatch` run
- **Updated 2026-11-27:** the agent runs on an explicit `engine.model`,
  `claude-haiku-5.5`, instead of `auto`, which gh-aw resolves at run time from a
  live catalog. In 12 owner-run local Copilot CLI benchmarks on six Issues
  (#81, #118, #147–150) it cost 5.44 AI credits against 90.92 for
  `claude-sonnet-5.5` (−94%) with all six paired verdicts equal. gh-aw makes
  threat detection inherit the agent model, so detection runs on it too instead
  of the `detection` alias. Runs in GitHub Actions use the Copilot CLI that
  gh-aw's compatibility window selects (1.0.103 at that date, not the CLI the
  benchmarks used), so the first controlled run confirms the model there. The
  prompt also states the exact, never numbered `### Candidate backlog entry`
  heading backlog promotion parses and requires the acceptance-label line on
  every `Keep`
- **gh-aw v0.89.21, checked from source on 2026-11-05:** the compiler adds an
  `aw_context` input to every `workflow_dispatch`, and the ID-49 guard refuses a
  non-empty value; `safe-outputs.add-comment.target` is read with `parseInt`
  (`62abc` becomes #62), and an empty value falls back to the triggering Issue;
  the setup action copies every `.cjs` helper into each job, so a custom step
  can `require` one after calling `setupGlobals`. Re-check these after any gh-aw
  upgrade. When a triage run fails, read the agent log for the model first
  (`model_not_supported`, `alias resolution`); a failed agent also fails the
  `detection` job, as a consequence rather than a second cause

Rejected:

- alternatives that give the agent direct, write-capable repository access —
  rejected for a narrower trust boundary
- re-running a failed run's jobs as the recovery step — a partial re-run reuses
  the earlier eligibility result, and #139 shows one failing to download the
  activation artifact
- replacing gh-aw's built-in `add-comment` to recheck the Issue just before
  posting — an Issue closed while the agent runs may still get its
  recommendation; triage changes nothing else and promotion refuses closed
  Issues, so that risk is accepted (decision D)

### Automatic backlog promotion

Status:

- accepted

Chosen:

- a plain GitHub Actions workflow (`.github/workflows/backlog-promotion.yml`)
  running the tested `scripts/backlog-promotion.mjs`; there is no model, so the
  accepted recommendation is copied as written and never re-evaluated
- a repository admin applying `triage: accepted` starts it; it fails closed
  (exactly one comment from the `issue-triage` workflow, verdict `Keep`, values
  that fit the fixed widths) and reports the reason and the recovery step on
  the Issue
- the built-in `GITHUB_TOKEN` opens a pull request that closes the Issue on
  merge; the owner approves its CI runs, reviews it and merges it
- one promotion runs at a time; the next ID follows the backlog and every ID an
  open pull request adds, and rows go to the end of `Todo`, so two promotions
  open side by side conflict instead of merging a duplicate ID

Rejected:

- an agentic workflow with a `create-pull-request` safe output — a model would
  re-derive what the owner already accepted, and its output cannot be unit
  tested
- a GitHub App or personal access token so CI starts without approval — a
  secret to manage for a click the owner makes while reviewing anyway
- shortening overlong titles or notes automatically — the owner edits the
  triage comment instead, so the row says exactly what was accepted

### Backlog sweep process

Status:

- accepted; implemented by backlog ID-39

Chosen:

- one canonical `backlog-sweep` skill holds the sweep procedure; it only
  recommends, and the owner decides before `docs/` changes through a normal
  reviewed PR. `task-readiness` stays a separate stage and the only way an item
  becomes `Ready`
- one plain, deterministic workflow (`.github/workflows/backlog-sweep.yml`,
  running the tested `scripts/backlog-sweep.mjs`) is the common request entry
  point: `workflow_dispatch` with a required reason, plus a weekly best-effort
  check. It only requests and tracks sweeps
- one persistent tracker Issue with the reserved `backlog-sweep` label: open
  means a sweep is requested, closed means none is pending. A request reopens it
  when it is closed and comments the reason; the owner closes it after checking
  that the latest reasons were covered
- triggers: fewer than 2 `Ready` items left when a `Ready` item is picked for
  work (a procedural rule for agents and people); a release, only after a
  successful deployment and production verification; and about 30 days since
  the last closing
- **Updated 2026-10-18:** the pickup trigger now applies when fewer than 2 other
  `Ready` items remain **or** they are less than 25% of all `Todo` rows,
  including the picked item. This supersedes the count-only pickup trigger
  above; other triggers remain unchanged. The 25–50% `Ready` target is soft,
  not a quota. Sweep recommends candidates but does not set `Ready`
- no longer wanted items move to a `Cancelled` section shaped like `Done`, so
  they keep their ID and the reason

Reason:

- **Updated 2026-10-18:** the original fixed count threshold did not scale
  with backlog size: 2 available `Ready` items out of 28 `Todo` rows are
  only about 7%, leaving too little choice. The percentage trigger keeps the
  future-work pool proportional without making 25–50% a hard quota
- the same procedure serves every trigger, so it lives once, in the skill, and
  neither the workflow nor the tracker repeats it
- one tracker gathers repeated triggers in one place; a new Issue per request
  would fill the raw idea inbox with reminders
- the backlog has no `In progress` state, so only the person or agent picking an
  item knows the pool just shrank
- a tag push is not proof of a verified release, and would fire at the start of
  a tag-triggered deployment once CD exists
- a sweep result PR can wait in review while a newer request arrives, so the
  tracker is not closed automatically

Consequences:

- the Ready-pool trigger depends on whoever picks work following the rule; it is
  procedural, and concurrent pickups are not tracked
- the release flow gains one owner step after verification; a future CD
  workflow calls the same entry point after a successful deployment and
  verification
- GitHub disables scheduled workflows in a public repository after 60 days
  without activity, so the periodic check is best effort
- backlog tooling checks formatting, duplicate IDs and the next free ID across
  `Todo`, `Done` and `Cancelled`

Rejected:

- detecting the Ready-pool threshold when a completed item reaches `Done` — the
  signal arrives one pull request after the work was picked
- an `In progress` state or reservation tracking — ceremony out of proportion to
  the problem
- triggering a sweep from a tag push
- closing the tracker from the result PR with a closing keyword
- running the sweep itself in CI — the automation only requests and tracks
  sweeps
- a fixed calendar schedule, which ignores sweeps that already happened, and an
  external scheduler

### Acceptance criteria lifecycle

Status:

- accepted; implemented by backlog ID-59

Chosen:

- **(A)** the pull request that moves an item to `Done` or `Cancelled` removes
  its `docs/acceptance-criteria.md` section. It first moves durable contracts
  and decisions into the canonical docs and regression checks into tests. Task
  history stays in Git and in pull requests; no archive of completed criteria
  is kept. For an owner-operated item, the runtime evidence goes in that pull
  request's description, without secrets, and the relevant canonical doc gets
  a one- or two-line summary that links it. Evidence already in Git is cited
  through a link pinned to a full commit SHA
- **(B)** a test in `pnpm test`, `scripts/acceptance-criteria.test.mjs`, is
  the standing safeguard, not a separate sweep process. It fails when the
  criteria file has a section for an item in `Done` or `Cancelled`, or for an
  ID that is not in the backlog, and it reports a `##` heading it cannot
  classify instead of skipping it. It reads lines, not Markdown: every line
  that opens a `##` heading counts, even in a code block, so a misjudged code
  block cannot hide a section. Sections are `##` lines only; the check does
  not look for a level-2 heading in another form, text over `---` (setext) or
  HTML `<h2>`. Catching those needs a Markdown parser, a dependency the owner
  declined in PR #169: neither form is used in the file, and Prettier rewrites
  a setext heading unless `<!-- prettier-ignore -->` keeps it
- **(C)** the ID-29 checks that have no recorded runtime result are listed in
  `docs/08-known-limitations.md` and tracked as Issue #162, now ID-62
- **(D)** ID-59 lands in two pull requests: first the lifecycle and the
  sections not related to production, then the production sections and the
  test
- **(E)** the _Not specified yet_ list is removed; the _Post-MVP_ list stays

Reason:

- in Issue #155 the file held 240,745 characters, 64% of them in the sections of
  19 `Done` items, and agents read it as routine context. Completed criteria
  had also started to contradict `main`, such as the scaffold endpoint ID-30
  removed
- a finished item's contracts belong in the canonical docs, where later work
  looks for them; its checklists and baselines are history
- a test runs on every pull request, while a sweep step depends on someone
  remembering it
- _Not specified yet_ repeated what `docs/backlog.md` shows, since an item in
  State `—` has had no readiness, and it had gone stale: it still named Issue
  #121, which became ID-48

Consequences:

- the owner accepted that runtime evidence in a pull request description is on
  GitHub only, not in Git: a squash merge builds its commit message from the
  commit messages
- each pull request that finishes an item also audits its criteria
- `git show <sha>:docs/acceptance-criteria.md` recovers any removed section

Rejected:

- an archive file of completed criteria — it would grow the same way
- a periodic cleanup process instead of a test
- renaming `#N` headings to `ID-N` — the test accepts both forms
