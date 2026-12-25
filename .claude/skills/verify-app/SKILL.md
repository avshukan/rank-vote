---
name: verify-app
description: Drive the running app in a real browser against a live API, to satisfy the "Manually verified end-to-end" item in the Definition of Done.
---

# verify-app

Prove a change works in the actual app, not only in jsdom. `AGENTS.md` makes
"Manually verified end-to-end" part of the Definition of Done. This skill
explains how to verify browser-facing changes.

## When to use

Any slice that touches `apps/web`, before opening the PR. API-only changes need
`curl` against a running API, not the browser half of this.

## Steps

1. **Serve the web app** with `make web` — the target builds and previews the
   production bundle, which is what end-to-end verification should exercise.

   The port is load-bearing: `CORS_ORIGIN` in `apps/api/.env` pins
   `http://localhost:5173`, which is why `make web` passes `--strictPort`. On
   any other port the API rejects the preflight and every fetch surfaces as a
   generic network error, which reads exactly like an app bug and sends you
   chasing the wrong thing.

   That also makes this ritual a **production-bundle-only** check, which is a
   real blind spot: #21 rendered a blank page under `pnpm dev` while `make web`
   stayed green, because Rollup converts CommonJS itself and the dev server does
   not. `packages/shared/src/dist-exports.test.ts` is the guard for that class
   of break; if your slice changes how `packages/shared` is built, render at
   least one route under `pnpm dev` as well.

2. **Start the API separately** — `make api` in its own terminal, not root
   `pnpm dev`. Root `pnpm dev` is one supervisor over both apps: killing the web
   port to restart it takes the API down with it.

3. **Seed real data** with `make seed`, so the browser drives real UUIDs. It
   creates four polls and prints a vote and a results URL for each: one with no
   ballots, one with a single winner, one with a tie at the top and a trailing
   option, and one with long content — unbroken URLs and a 48-character word,
   the two longest options tied for first — for layouts at 320 px (ID-6).

   The first three exist because a results page is in one of those states and
   verifying only the middle one leaves the others unproven — the tie is what
   exercises shared position ranges, and the empty poll is a different render
   path, not a table of zeroes.

   The ballots are not optional garnish: without them the results page renders
   all-zero scores and proves nothing. A ballot must rank every option, so the
   target builds `entries` in `python3` rather than in the shell — zsh does not
   word-split an unquoted variable, so collecting the option ids into a string
   and expanding it (`set -- $ids`) yields one argument, not N, and the API then
   rejects the ballot with a `400` that looks like a validation bug in the app.
   That trap is worth naming twice: it also catches you when you skip the target
   and hand-roll a fixture with `curl`.

4. **Render each route in a real browser.** Prefer browser automation exposed by
   the active agent when it can navigate, inspect the DOM, and report console
   errors. When no browser tool is available, use the repository fallback:

   ```bash
   make render-app URL="http://localhost:5173/<path>"
   ```

   `scripts/dump-dom.mjs` finds Chromium in Playwright caches and common macOS,
   Linux, and Windows locations, isolates each browser profile, and waits for
   fetches and re-rendering. Set `BROWSER_BIN=/path/to/chromium` when discovery
   cannot find an installed browser. The script accepts only loopback URLs.

   Under `pnpm dev` the dump carries the react-refresh preamble and the whole
   unbundled stylesheet ahead of the app markup — ~14 kB of it, against ~400
   bytes in the production bundle. Stripping the tags and reading the first
   lines therefore shows build noise, not the page: anchor on `id="root">`.

   The routes (`apps/web/src/App.tsx`) are **singular** — `/poll/:id` — while
   the API path is plural (`/api/v1/polls/:id`). Guessing the plural form on the
   web side hits the `*` catch-all and renders the not-found page, which is
   indistinguishable from a real bug:
   - `/` — create-poll form
   - `/poll/:id` — vote page
   - `/poll/:id/results` — results page
   - anything else — shared `NotFound`

5. **Assert on the rendered DOM,** not on the HTTP status — the SPA answers `200`
   for every path, including the ones that render the 404 page. Check markers
   that distinguish the states (`<h1>` text, a button label, an option).

   The `render-app` fallback proves only the _first paint_ of a route: it loads,
   waits and prints once. An integrated browser tool can additionally exercise
   clicks, typed input, and `localStorage` across navigations. If only the
   fallback is available, interactive behaviour rests on the Vitest + RTL tests.
   Say which level was covered when reporting the verification.

6. **Read stderr too.** Console errors and CORS failures land there, not in the
   dumped DOM. An empty `<div id="root"></div>` plus an `Uncaught` line in stderr
   means the bundle failed to boot — the page is not "still loading".

7. **Cover the error paths,** not just the happy one: an unknown id (API `404`),
   a malformed URL, and at least one real record.

8. **Check 320 CSS px when the change affects responsive layout** — markup,
   classes or content that can change how wide a page renders. Every width from
   320 CSS px up is supported (ID-6). Open each affected route in a viewport
   320 CSS px wide, for example DevTools device mode; the `render-app` fallback
   only dumps the DOM and cannot measure. For ballot and results pages use the
   `long content` poll from `make seed`. Check that:
   - the page does not scroll sideways: `document.documentElement.scrollWidth`
     is at most 320. Compare with 320, not `window.innerWidth`: under mobile
     emulation an overflowing page widens the layout viewport, so that
     comparison always passes
   - every `button`, `a[href]` and `input` is at least 24×24 CSS px

   For touch gestures, drag and drop, or an automated measurement, use an
   emulated phone; see "Mobile and touch checks" below.

## Mobile and touch checks

Recipes that worked for the 320 px contract (ID-6), touch drag (ID-47) and
installability (ID-11):

- `make render-app` cannot emulate a phone. Install `playwright-core` into a
  scratch directory, never the repository, at the version whose Chromium is
  already in the Playwright cache (`~/Library/Caches/ms-playwright/` on macOS).
  Use a context with `isMobile`, `hasTouch` and `deviceScaleFactor: 2`.
- Check overflow per element too: a flex input beside a button can overflow its
  column while the page itself stays within 320 px.
- CDP `Input.dispatchTouchEvent` sequences produce real scrolling. Headless
  Chromium raises no long-press menu, even on plain text, so test `contextmenu`
  cancellation by dispatching one mid-hold.
- Route stubs must match the API origin (`http://localhost:3000/**`): a bare
  `**/results` glob also catches the SPA's own page navigation.
- A touch-drag target below the fold hands the drag to dnd-kit auto-scroll,
  which runs to the page end. Scroll the ranking list to the viewport top first
  so source and target rows are both visible.
- dnd-kit sensors listen for `keydown` on `document`, not `window`; synthetic
  Space, Arrow and Escape events dispatched on `window` silently do nothing.
- Make a visual check prove it can fail: build a before and an after bundle into
  scratch `outDir`s from a one-line mutation and run the check on both. To try a
  style fix without touching the source, inject it with `page.addStyleTag`.
- Paint order: measure which share of points along the dragged row's vertical
  centre line (one x, y across the row's height) hits the row itself with
  `elementFromPoint`.
- Installability: under `browser.newContext()` CDP
  `Page.getInstallabilityErrors` always adds `in-incognito`. Use
  `chromium.launchPersistentContext(<scratch dir>)` with the full Chrome for
  Testing binary from the Playwright cache. Any localhost port counts as secure,
  so a `python3 -m http.server` of a scratch build works.

## Gotchas learned the hard way

- If the app misbehaves, compare it with `main` in a separate worktree when
  practical. Do not stash or rewrite user changes solely to run this check.
- Kill the servers when done: `make down`. If `make web` is running as a
  background job, expect it to report a _failure_ right after — `vite preview`
  is killed by the signal and exits `143`, which surfaces as
  `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL` and a non-zero `make` status. That is the
  teardown, not a broken build; check the log for the `✓ built` line before
  spending a call on it.
- `make seed` creates four polls, but the API allows only five poll creations
  per hour from one client IP (ID-31). After one seed, a single further poll
  fits in that hour; a second `make seed` stops part-way with
  `HTTP Error 429: Too Many Requests`. The limit is kept in the API's memory,
  so restarting `make api` resets it. Repeated automated runs can stub
  `POST /polls` instead.
