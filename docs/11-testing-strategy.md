# Testing Strategy

## Principles

- test business logic thoroughly
- keep integration tests focused on API contracts
- avoid over-testing UI in MVP
- tests are part of the Definition of Done

---

## Backend

### Unit Tests

Target: domain and application layer logic.

What to test:

- Borda count calculation
- ballot validation (strict ranking, all options present)
- domain entities and value objects

Framework: Jest (built-in with NestJS)

Location: co-located with source files (`*.spec.ts`)

---

### Integration Tests

Target: HTTP API endpoints.

What to test:

- create poll: valid and invalid inputs
- submit ballot: valid and invalid inputs
- get results: with and without ballots

Framework: Jest + Supertest (NestJS testing utilities)

Location: `apps/api/test/`

Notes:

- local Compose provisions a fixed `rank_vote_test` database separate from the
  development database
- `apps/api/test/run-e2e.mjs` gives every e2e process an explicit test-only
  `DATABASE_URL`; it reads only `TEST_DATABASE_URL` (or its fixed local test
  default), validates that the database name is exactly `rank_vote_test`, and
  never falls back to the development URL
- before Jest starts, that runner executes `prisma db push --force-reset`, so
  consecutive runs cannot inherit state; it also builds the API so lifecycle
  tests execute fresh production JavaScript
- CI supplies the same PostgreSQL test database through a native service
- unit tests continue to mock Prisma and remain database-free

### Graceful shutdown

`shutdown.e2e-spec.ts` forks an isolated HTTP/IPC fixture using the compiled
production `AppModule` and `configureApp`, with the real Prisma PostgreSQL
adapter and the same isolated test database. It exercises both real `SIGTERM`
and explicit `app.close()`:

- an active keep-alive HTTP request waits on an IPC barrier; no timing sleeps
- after HTTP closing begins, a fresh connection is refused and Prisma's destroy
  hook has not yet run
- releasing the request lets it query PostgreSQL again and return its full body
- an observer around the original `PrismaService.onModuleDestroy()` proves one
  invocation and completion; `pg_stat_activity` confirms the child's uniquely
  tagged connections exist before shutdown and are gone before process exit
- the final Nest hook reports the signal; the parent releases its test-only
  barrier and observes Nest's normal re-raised `SIGTERM`, or natural exit `0`
  for `app.close()`, within a five-second shutdown deadline

Forced child termination is failure cleanup only and cannot make an assertion
pass. The fixture and its route are excluded from the production build/image.
The keep-alive client remains open until after exit, so closing the client in
the harness cannot hide an HTTP draining regression.

### Rate limiting

Backlog #31 added API-level tests for both protected POST routes. Tests exercise
the first allowed requests and the first `429`, independent route buckets and
client IPs, counting of invalid attempts, fixed-window expiry, non-extension by
rejected attempts, and the `Retry-After`/Nest error contract. They also prove
that representative product GETs and `/api/v1/health` remain unthrottled.

Time and production limits are injected or otherwise controlled in tests; the
suite uses a fake clock and small test-only limits instead of waiting or sending
hundreds of requests. Proxy tests cover both the zero-trust default (a supplied
forwarding header cannot select a key) and the explicitly configured trusted-hop
mode.

---

## Frontend

### Unit Tests

Target: utility functions and result display logic.

What to test:

- position labels in the score table, including the tie form (`1-2`, `1-2`, `3`)
- `localStorage` helpers for duplicate-vote protection

The API returns `scores` already sorted (score DESC, then option order ASC), so
the frontend has no sorting or counting logic of its own to test — only how that
order is rendered.

Framework: Vitest (built-in with Vite)

Location: co-located with source files (`*.test.ts`)

---

### Component Tests

MVP: minimal component testing.

Focus:

- ranking form renders options correctly and submits them in the displayed order
  (the list starts in the poll's own option order, so a ballot is always complete
  and the submit button is never disabled)
- results page renders winner, score table and the zero-ballot state
- loading and error/retry states of pages that fetch
- ballot dragging: a touch swipe is left to scroll the page, a press and hold
  starts a touch drag, a mouse drag starts after 8 px, a dragged row keeps
  its own height over taller and shorter rows, and only the dragged row is
  raised (`z-20`). After a cancel the row holds a middle layer through a
  stepped transition until its return ends, so a drag started meanwhile is
  still raised above it. jsdom has no layout, so these tests give each
  ranking row a stubbed box; it paints nothing and runs no transitions, so
  the layers are observed as the classes and the declared transition, and
  the paint order itself is checked in the browser

Framework: Vitest + React Testing Library

---

### Mobile layout

jsdom has no layout, so the ID-6 mobile contract (`docs/06-decisions.md`,
"Mobile layout from 320 CSS px") is checked in Chromium with mobile and touch
emulation, against `make web` and `make api`. `verify-app` step 8 describes the
measurement at 320 CSS px; this check repeats it at 375.

- **Pages,** each at 320 and 375 CSS px: the create form with 2 and 10
  options, "Poll created" with its share link, the ballot with a few and with
  10 options, the results with a single winner, tied winners and no ballots,
  the Details view and "Poll not found". The ballot, results and Details view
  use the `long content` poll from `make seed`. A page added later joins the
  list
- **Measurements** on each: `document.documentElement.scrollWidth` is at most
  the emulated width (compare with that width, not `window.innerWidth`), and
  every `button`, `a[href]` and `input` is at least 24×24 CSS px
- **Gestures** at 320 px on the `long content` ballot: a swipe scrolls and
  keeps the ranking, a press, hold and move reorders, and a tap on ↑/↓ moves
  one place. At 1280 px a mouse drag still reorders

---

## Repository Tooling

Node helpers under `scripts/` use the built-in `node:test` runner with
co-located `*.test.mjs` files. The root `pnpm test` runs these before the
workspace Jest and Vitest suites.

Manual browser helpers such as `make render-app` are smoke-verification tools,
not automated end-to-end tests.

---

## Containerization

Backlog #27 added infrastructure checks at the boundary where unit and existing
API integration tests cannot catch packaging errors:

- build both application images from a clean checkout, with an explicit local
  `VITE_API_URL` build argument for the web image
- validate the resolved Compose model
- start an isolated stack with a fresh PostgreSQL volume and wait for the
  `migrate`, API and web health conditions
- smoke-check `/api/v1/health`, one existing product API request, the web root
  and a direct nested SPA route
- run ordinary `docker stop --timeout 10` against the production API container;
  require a stopped, non-OOM container with exit `143` (Nest re-raises SIGTERM)
  or `0`, and elapsed time below ten seconds. Exit `137` (SIGKILL), other error
  exits and reaching the grace deadline fail the check
- restart the stopped API and require its Docker healthcheck and HTTP liveness
  to pass again

`make container-smoke` runs this check locally with isolated published ports
and removes its temporary database volume afterward. CI's `containers` job
runs the same image-build and container smoke path. The existing API e2e
suite may continue using CI's native PostgreSQL service; the container check is
about image contents, migration/startup ordering and networking rather than a
second exhaustive API suite. Manual browser verification still covers the full
create → share → vote → results flow through the containerized services.

### Production deployment verification

`pnpm test:tools` includes Python standard-library tests for production config,
rendered-model validation, exact SHA/CI identity, missing-volume refusal,
cross-process locking, manifests, migration failure and rollback. Process
verification tests require `docker top <api-container> -eo pid,comm` and exactly
one `node` command, rejecting zero or multiple Node processes. No VPS or
production credentials are used. `make prod-check` also renders the real Compose
definition with disposable dummy credentials. `make prod-smoke` validates that
model, substitutes randomly named local networks/volume, then exercises real
PostgreSQL bootstrap privileges, offline migrations, Caddy routing/spoofed
headers, separate peer buckets, the complete vote flow, graceful stop,
database-unavailable startup recovery and persistence across recreation. CI's
`containers` job runs both targets after the unchanged `make container-smoke`.
Python 3.9+ is required for tooling tests; no Python packages are installed.

Backlog #29 extends container verification at the production boundary without
turning the shared VPS into a general test environment. Before a release is
recorded as current:

- inspect the resolved production Compose model, external-network membership,
  published ports and VPS listeners/firewall for both IPv4 and IPv6
- verify Caddy's validated configuration, HTTPS/certificate state, forwarding
  header normalization and the one-hop `TRUSTED_PROXY_HOPS=1` boundary
- exercise `/api/v1/health`, the HTTPS frontend, a direct SPA results route and
  one complete public poll → ballot → Borda-results flow
- restart/recreate the application and PostgreSQL containers with the existing
  external volume and prove the smoke record persists
- verify that public connections to API `3000` and PostgreSQL `5432` fail and
  that existing sites behind the separately managed Caddy still respond

The proxy/rate-limit check uses controlled invalid requests and then restarts
the single API container to clear only that test bucket before the user-flow
smoke. It must not consume the bucket of an unrelated production user. The
retained smoke poll and recorded ID were used by #28 to verify that the first
offsite dump and restore contained known application data.

Backlog #35 provides the signal-lifecycle and Docker stop coverage described
above. #29 consumes that behavior and configures the production grace period.

The list above is the first deployment's, and it stays with infrastructure
changes. A tag-triggered release (ID-42) verifies deterministically instead:
preflight, image checks, internal verification, the public smoke flow and a
read of the previous release's smoke poll. Its tests use no VPS, network or
credential. `scripts/release.test.mjs` drives Prepare release, the validation
before approval (including a release-prep pull request merged after `main`
moved), the deploy job's SSH contract and the sweep request against an
in-memory GitHub API. It also checks that only the approved deploy job holds
the `production` Environment and its secret. The Python tests cover the
unauthenticated GitHub reads with their fail-closed errors, the release
ordering rules, the lock handover, the unattended release and its curated
output, and the VPS wrapper. `make prod-smoke` runs the automated public
verification against its own stack.

---

## What Is NOT Tested in MVP

- end-to-end browser tests (Playwright/Cypress)
- performance tests
- accessibility audits (deferred)
- visual regression tests

---

## Coverage Expectations

- domain logic: high coverage
- API endpoints: covered by integration tests
- UI components: basic smoke coverage only
