# Acceptance Criteria

Agreed scope per open `docs/backlog.md` item, settled **before** the code is
written (`docs/07-process.md`, How We Work). One section per item, added by
`task-readiness`; a checked box means the shipped behaviour matches. The pull
request that moves an item to `Done` or `Cancelled` removes its section
(`docs/07-process.md`, Acceptance criteria lifecycle).

## ID-20 Refresh results button

Manual result refresh for the existing results pages until ID-16 ships
real-time updates. Frontend only: no API, shared-package or storage changes.

Refresh and Retry keep the counting method the page shows, selected by ID-8's
`method=BORDA|IRV` query parameter. These method rules hold whether ID-8 ships
before or after ID-20: if ID-20 ships first, there is no `method` yet, and the
IRV rules and checks below apply once ID-8 adds it.

### Scope

- [ ] Add a visible "Refresh results" button on `/poll/:id/results` and
      `/poll/:id/results/options/:optionId` in loaded states, including the
      zero-ballot state
- [ ] Clicking the button re-fetches `GET /polls/:id/results` for that poll and
      the currently selected counting method, and re-renders from the fresh
      response
- [ ] On Borda Results and Details, refresh keeps Borda behavior; an omitted
      `method` may still use the BORDA default
- [ ] On IRV Results and Details, refresh requests
      `GET /polls/:id/results?method=IRV` and never switches the page from IRV
      back to Borda
- [ ] The button keeps each page on its current route (`/results` or
      `/results/options/:optionId`), including its `method` query parameter
- [ ] The button follows the ID-6 mobile contract, whether ID-6 ships before or
      after ID-20: it is at least 24×24 CSS px and adds no horizontal scrolling
      at 320 CSS px
- [ ] API and shared DTO contracts stay unchanged

### States and edge cases

- [ ] `404` remains the shared not-found state with no Retry and no refresh
      button
- [ ] Network/5xx load failures remain retryable through the existing Retry
      button. Retry re-fetches the currently selected method, so a failed IRV
      request retries IRV rather than the default Borda method
- [ ] The existing score-breakdown link and back-link behavior stays unchanged
- [ ] The vote-submitted banner on the results page remains unchanged

### Verification

- [ ] **Web tests (Vitest):** both views re-fetch on "Refresh results" from a
      loaded state; existing not-found and Retry behavior still passes
- [ ] **Web tests (Vitest), IRV:** "Refresh results" on IRV Results and on IRV
      Details requests `method=IRV`, and the selected method remains IRV: the
      URL keeps `method=IRV` and the page still renders the IRV variant. A
      failed IRV load retries with `method=IRV`
- [ ] **API tests:** unchanged (manual refresh reuses the existing
      `GET /polls/:id/results` contract)
- [ ] **Manual:** against `make web` + `make api`, submit a ballot in one tab,
      use "Refresh results" in another tab on both pages, and see updated
      totals without navigation

### Out of Scope (tracked separately)

- Live automatic updates (push/polling/websockets) → ID-16
- Extracting shared load/error/retry/refresh logic between results views → ID-26

### Readiness Decisions

- Accepted by the owner: "Refresh results" appears on both `/poll/:id/results`
  and `/poll/:id/results/options/:optionId`, because both can become stale
- Accepted by the owner: ID-20 is temporary and should be removed by default
  once ID-16 lands, unless ID-16 explicitly keeps it as fallback
- Accepted by the owner: refresh, and the existing Retry, re-fetch the
  currently selected counting method and keep the route's `method` query
  parameter. This is a compatibility update for ID-8's method selection, not a
  new feature
- Implementation choices, settled in the implementation PR and its review:
  button placement, whether refresh is disabled while a request is in
  flight, and how much shared fetch/retry logic is reused without doing ID-26
- Accepted by the owner in the 2026-10-19 backlog sweep: the button follows the
  ID-6 mobile contract, like ID-19's Details view
- No architectural or product questions remain open for ID-20.

---

## #32 Automate offsite backups

Stage 2 of the staged backup plan in `docs/10-storage.md`: a daily logical dump
of production `rank_vote_prod` is stored in Cloudflare R2, outside
DigitalOcean, with Bucket Lock immutability, lifecycle retention, email
alerting and a documented restore path. The repository implementation merges
first; #32 moves to `Done` only after the owner-operated production evidence
below.

### Storage and access

- [ ] Backups are stored in one private R2 bucket dedicated to Ranking Vote
      backups, in the owner's existing Cloudflare account
- [ ] Objects rely on R2's built-in encryption at rest; there is no client-side
      encryption
- [ ] The VPS holds only an `Object Read & Write` token scoped to that bucket;
      no admin-level Cloudflare token is stored on the VPS
- [ ] A Bucket Lock rule retains every object for 30 days: while the lock is
      active, the object cannot be deleted or overwritten with the VPS
      credentials
- [ ] A lifecycle rule deletes objects after 90 days
- [ ] R2 and Healthchecks.io credentials are kept separately from `prod.env`, in
      a root-only location outside git and every build context; `prod.env` and
      its validation are unchanged
- [ ] No credential appears in command arguments, output, logs, the repository
      or evidence

### Backup run

- [ ] `make prod-backup` creates a custom-format `pg_dump -Fc` dump of
      `rank_vote_prod` through `docker exec` in the running production
      `postgres` container while production stays online; it never stops or
      recreates a service and never copies or mutates
      `rank_vote_prod_postgres_data`
- [ ] Before upload the dump is validated as a readable PostgreSQL archive,
      and an integrity checksum is kept with it; a dump that fails validation
      is not uploaded and the run fails
- [ ] The dump is uploaded with `rclone` from a container image pinned by digest;
      nothing else is installed on the host
- [ ] Each run adds new objects and never deletes or overwrites existing ones;
      retention belongs to the lifecycle rule
- [ ] No dump remains on the VPS after a run, successful or not
- [ ] The backup does not depend on GitHub or CI availability
- [ ] A systemd timer on the VPS host runs the backup once a day (RPO 24 hours);
      how the timer is installed and enabled is documented in
      `docs/production.md`

### Failure notification

- [ ] A successful backup shows as healthy in Healthchecks.io
- [ ] A failed backup exits non-zero with a secret-free message and results in
      an email alert to the owner
- [ ] A missed scheduled run also results in an email alert

### Restore

- [ ] `docs/production.md` documents a manual production restore drill: an R2
      backup is downloaded outside DigitalOcean, its integrity checked, restored
      into a fresh isolated PostgreSQL 17, and verified through the recorded
      smoke poll by the API of the deployed release, as in #28
- [ ] The drill runs every six months, at #32 completion, after changes to the
      backup tooling and after a PostgreSQL major-version change
- [ ] `docs/production.md` documents a safe production recovery path from an R2
      backup that is compatible with the existing production constraints: it is
      owner-operated and never automatic, it does not delete, reset or silently
      replace `rank_vote_prod_postgres_data` or existing data, and the
      application keeps using the non-superuser `rank_vote_app` without the
      bootstrap credential. The implementation PR details and reviews the exact
      procedure
- [ ] The target recovery time (RTO) is 24 hours, best effort

### Automated verification

- [ ] Unit tests cover the new behaviour, including credential validation,
      failure paths, no upload after a failed dump or validation, and
      secret-free output
- [ ] `make prod-smoke` automatically checks the restore path locally: a dump of
      its disposable production-model database, taken through the backup code
      path, is restored into a fresh disposable PostgreSQL initialized like
      production and read back through the API using the production
      application role
- [ ] `make verify`, `make prod-check` and `make prod-smoke` pass without R2 or
      Healthchecks.io credentials

### Production evidence

- [ ] At least one timer-initiated run successfully stored a backup in R2
- [ ] The restore drill from R2 succeeded
- [ ] A deliberately induced backup failure, touching neither production data
      nor services, produced an email notification
- [ ] Bucket Lock (30 days) and lifecycle deletion (90 days) are configured and
      checked: an object under an active lock cannot be deleted or overwritten
      with the VPS credentials, and the lifecycle rule is present
- [ ] The owner records UTC times, object names, integrity and restore results
      without any secret; #32 moves to `Done` only after all of the above

### Out of Scope (tracked separately)

- Automated periodic restore of production backups — no backlog item until
  needed
- General production monitoring, uptime and alerting → #33
- PITR/WAL archiving and replication; managed PostgreSQL remains Stage 3
- A second backup provider
- Backups of `prod.env`, `deploy-state` and the Caddy configuration

### Readiness Decisions

- Confirmed by the owner in the #32 design loop: Cloudflare R2 in the existing
  account with one private bucket; R2's built-in encryption only; a
  bucket-scoped `Object Read & Write` token on the VPS and no admin-level token;
  Bucket Lock 30 days; lifecycle deletion after 90 days; a daily backup
  (RPO 24 hours); Healthchecks.io with email; a restore drill every six months
  and on events; RTO 24 hours best effort; `pg_dump -Fc` through
  `docker exec`; upload with `rclone` pinned by digest; a systemd timer on the
  VPS host; a manual production restore drill and a local automated
  restore-path check in `prod-smoke` as part of #32; `Done` only after
  production evidence.
- Implementation choices, settled in the implementation PR and its review:
  - the Healthchecks.io signalling protocol and check timing
  - the format and location of the separate credentials file
  - object naming and whether the checksum is a separate object or metadata
  - behaviour when a run overlaps a deployment and the production lock; it must
    neither alter the deployment nor fail silently
  - the `rclone` configuration
  - the failure-injection mechanism for the production evidence
  - the timer's time of day and missed-run catch-up
  - whether production restore gets its own `make` target
  - the PostgreSQL role used for `pg_dump`
  - installing the systemd units through `prod-deploy` or a separate owner step
  - the exact production recovery sequence, including a new VPS, the fixed
    host IPv4, DNS and Caddy, and the handling of a damaged database
- No architectural or product questions remain open for #32.

---

## ID-8 Add IRV counting

Add Instant-runoff voting (IRV) as a second counting method, while keeping
Borda behavior intact. This item extends the existing results contract and
results UI to support selecting one method at a time. Method comparison remains
separate work in ID-10.

### API and shared contract

- [ ] `GET /polls/:id/results` accepts optional query parameter
      `method=BORDA|IRV`
- [ ] If `method` is omitted, the API returns Borda (`method: "BORDA"`)
- [ ] If `method` is present but unsupported, the API returns `400 Bad Request`
- [ ] `404 Not Found` for unknown poll remains unchanged for any method
- [ ] `PollResultsResponseDto` is a discriminated union with two variants:
      Borda (`method: "BORDA"`) and IRV (`method: "IRV"`)
- [ ] Borda variant stays behavior-compatible with ID-4 and ID-19
- [ ] IRV variant includes:
      `{ pollId, title, method: "IRV", winners, rounds, standings, totalBallots }`
- [ ] `standings` includes `{ optionId, text, placeFrom, placeTo }` for every
      poll option in non-zero-ballot results
- [ ] `standings` is sorted by `placeFrom` ascending; options that share a
      place range are ordered by `option.order` ascending, so the web renders
      the final ranked option list in response order without deriving it
      client-side
- [ ] `winners` matches exactly the standing group whose `placeFrom` is `1`
- [ ] Every IRV `rounds[]` entry includes:
      `{ round, tallies, eliminatedOptionIds }` and optional `tieBreak`
- [ ] Every IRV `tallies[]` entry includes `{ optionId, text, votes }`
- [ ] IRV `tieBreak` uses the rank-profile contract:
      `{ rule: "RANK_PROFILE", tiedOptionIds, comparisons, allActiveCandidatesStillTied }`
- [ ] In IRV `tieBreak`, `tiedOptionIds` is the original lowest first-choice
      tie-set for that round; each `comparisons[]` entry contains counts for the
      current tie-set before narrowing, and later entries contain only
      candidates that survived the previous comparison
- [ ] `comparisons[]` starts at rank 2. Rank 1 counts are the round's
      first-choice `tallies` and are not repeated in `comparisons[]`
- [ ] No new endpoint is added; ID-8 extends only
      `GET /polls/:id/results`
- [ ] `Poll.countingMethods` is not persisted or updated in ID-8; Prisma schema,
      poll create/get contracts and storage remain unchanged

### IRV full-ranking algorithm and tie-break behavior

- [ ] IRV builds a complete ranking bottom-up by repeated elimination
- [ ] A first-choice majority does **not** terminate counting; rounds continue
      until all places are assigned
- [ ] Each round uses only active candidates: eliminated candidates are removed
      from every ballot and ranks are compressed before counting
- [ ] For each round, find the candidate(s) with the minimum first-choice count
- [ ] If several are tied for the minimum, compare only that tie-set by
      second-place counts and keep only candidates with the minimum count
- [ ] If one candidate remains in the tie-set, eliminate that candidate
- [ ] If several remain, continue narrowing with third-place counts, then later
      ranks, each time comparing only tie-set survivors
- [ ] If candidates remain tied after every available rank and they are a subset
      of active candidates, eliminate all of them simultaneously
- [ ] If candidates remain tied after every available rank and they are all
      active candidates, none is eliminated; they share all remaining top places
      and are all winners
- [ ] Each eliminated group fills the lowest still-unassigned places; if `k`
      candidates are eliminated together, they share that `k`-place range
- [ ] `rounds` contains only rounds in which either an elimination decision is
      made or a terminal full tie among all remaining active candidates is
      recorded
- [ ] When the last elimination leaves exactly one candidate active, that
      candidate receives place 1 and becomes the sole winner directly from the
      resulting standings; no synthetic final round containing only that
      candidate is added to `rounds`
- [ ] Zero ballots is a separate case: the IRV response has `winners: []`,
      `rounds: []`, `standings: []` and `totalBallots: 0`; no places are
      assigned before at least one ballot exists

### Results page scope (no ID-10 absorption)

- [ ] `/poll/:id/results` exposes a minimal method selector for `BORDA` and
      `IRV`, showing one method at a time
- [ ] Method selection is reflected in the query parameter sent to
      `GET /polls/:id/results`; omitted method keeps BORDA default behavior
- [ ] Borda keeps the existing score table and score-breakdown flow from ID-19
- [ ] IRV shows a round-based explanation and standings from the API response
- [ ] Extend `/poll/:id/results/options/:optionId` for IRV: when `method=IRV`,
      navigation between Results and Details preserves `method=IRV`
- [ ] IRV Details explains the selected option's final place using that option's
      round/elimination/tie-break history
- [ ] If ID-20 ships before ID-8, ID-8 extends ID-20's method rules to IRV:
      Refresh and Retry on IRV Results and Details request `method=IRV`, and
      ID-8 adds ID-20's IRV web tests
- [ ] No side-by-side method comparison, no “different winner” surface and no
      multi-method analytics (these remain ID-10)

### Mobile (ID-6 contract)

These rules hold whether ID-6 ships before or after ID-8.

- [ ] From 320 CSS px upward, the results page with its method selector, for
      both methods, and the IRV Details view need no horizontal scrolling
      (`document.documentElement.scrollWidth <= W` at 320 and 375 px). The poll
      title and option text wrap, in the rounds and standings too, including a
      single unbroken token
- [ ] Every interactive control ID-8 adds — the method selector and the links
      between IRV Results and IRV Details — is at least 24×24 CSS px

### Required automated domain fixtures (must be tests)

- [ ] **Fixture 1 — rank-profile narrowing, full standings** is a required domain
      test.

```text
Ballots (10 total):
ACDB
ACDB
ADCB
ADCB
BACD
BADC
CADB
CBAD
DBCA
DBCA
```

```text
Round 1:
first: A=4 B=2 C=2 D=2
rank 2 for B/C/D: B=3 C=2 D=2
rank 3 for C/D: C=5 D=4
```

```text
Eliminate D -> place 4.
After compression, round 2: A=4 B=4 C=2.
Eliminate C -> place 3.
After C elimination, one ballot transfers to A and one to B.
Round 3: A=5 B=5.
A/B remain identical through the full profile.
```

```text
Expected:
A = places 1-2
B = places 1-2
C = place 3
D = place 4
winners = [A, B]
```

- [ ] **Fixture 2 — complete symmetric tie from the start** is a required domain
      test.

```text
ABC
BCA
CAB
```

```text
Profiles:
A=[1,1,1]
B=[1,1,1]
C=[1,1,1]
```

```text
Expected:
A = places 1-3
B = places 1-3
C = places 1-3
winners = [A, B, C]
```

- [ ] **Fixture 3 — zero first-choice candidate and rank compression** is a
      required domain test.

```text
CABD
DBAC
CBDA
BDCA
CDAB
```

```text
Round 1:
A=0 B=1 C=3 D=1
```

```text
Eliminate A -> place 4.
Compressed ballots:
CBD
DBC
CBD
BDC
CDB
```

```text
Round 2:
B=1 C=3 D=1
rank 2 for B/D: B=3 D=2
Eliminate D -> place 3.
```

```text
Round 3:
B=2 C=3
Eliminate B -> place 2; C remains -> place 1.
```

```text
Expected standings:
C=1
B=2
D=3
A=4
winners=[C]
```

- [ ] **Fixture 4 — unresolved tie among a subset** is a required domain test.

```text
ABCD
ACBD
DBCA
DCBA
BADC
CADB
```

```text
Round 1 first choices:
A=2 B=1 C=1 D=2
```

```text
B/C profiles:
B=[1,2,2,1]
C=[1,2,2,1]
```

```text
Tie-set at minimum first-choice count is B/C.
rank 2 for B/C: B=2 C=2
rank 3 for B/C: B=2 C=2
rank 4 for B/C: B=1 C=1
B/C remain indistinguishable through all ranks and are only a subset of active
candidates, so eliminate B and C simultaneously.
Round 2 (A vs D): A=4 D=2.
Eliminate D -> place 2; A remains -> place 1.
Expected final standings:
A=1
D=2
B=3-4
C=3-4
winners=[A]
```

- [ ] **Fixture 5 — three candidates eliminated simultaneously** is a required
      domain test.

```text
ABCDE
ABCDE
ACDBE
ACDBE
ADBCE
ADBCE
EBCDA
ECDBA
EDBCA
```

```text
Round 1:
A=6 E=3 B=0 C=0 D=0
```

```text
Profiles:
B=[0,3,3,3,0]
C=[0,3,3,3,0]
D=[0,3,3,3,0]
```

```text
Tie-set at minimum first-choice count is B/C/D.
rank 2 for B/C/D: B=3 C=3 D=3
rank 3 for B/C/D: B=3 C=3 D=3
rank 4 for B/C/D: B=3 C=3 D=3
rank 5 for B/C/D: B=0 C=0 D=0
B/C/D are indistinguishable but are only a subset of active candidates, so
eliminate all three simultaneously. They share places 3-5.
Remaining A/E: A=6 E=3.
Eliminate E -> place 2; A remains -> place 1.
```

```text
Expected:
A=1
E=2
B=3-5
C=3-5
D=3-5
winners=[A]
```

- [ ] **Fixture 6 — early absolute majority does not stop ranking** is a required
      domain test and regression.

```text
ABCD
ACDB
ADBC
ABDC
BCDA
CDBA
DCBA
```

```text
Round 1:
A=4 B=1 C=1 D=1
```

```text
A already has 4/7 first choices, but counting MUST continue because complete
standings are required.
rank 2 for B/C/D: B=2 C=3 D=2
B and D share the minimum rank-2 count (2), so C (rank-2 count 3) is narrowed
out; survivors: B/D.
rank 3 for B/D: B=3 D=3
rank 4 for B/D: B=1 D=1
B/D remain indistinguishable through all ranks and are only a subset of active
candidates, so eliminate B and D simultaneously.
```

```text
Expected:
A=1
C=2
B=3-4
D=3-4
winners=[A]
```

- [ ] **Fixture 7 — two-candidate complete tie** is a required domain test.

```text
AB
BA
```

```text
Expected:
A=1-2
B=1-2
winners=[A,B]
```

- [ ] **Fixture 8 — zero ballots** is a required domain test.

```text
Expected:
winners=[]
rounds=[]
standings=[]
totalBallots=0
```

### General domain-test invariants (required)

- [ ] For non-zero ballots, every poll option appears exactly once in
      `standings`
- [ ] For non-zero ballots, final place ranges cover the complete `1..N`
      ranking without gaps
- [ ] Candidates eliminated in one group receive the same place range
- [ ] `standings` is sorted by `placeFrom` ascending, then by `option.order`
      ascending
- [ ] `winners` exactly match the standing group whose `placeFrom` is `1`
- [ ] Every `rounds[]` entry either eliminates at least one candidate or
      records a terminal full tie among all active candidates; no round holds
      a single active candidate
- [ ] `rounds` and `standings` agree about elimination order
- [ ] Rank-profile comparison never includes a candidate removed from the
      current tie-set
- [ ] Eliminated candidates never participate in later rounds

### Verification

- [ ] **Domain tests (`irv.spec.ts`):** implement all 8 fixtures above as
      executable tests, plus the required invariants
- [ ] **API e2e (`polls.e2e-spec.ts`):** omitted `method` returns Borda variant
- [ ] **API e2e (`polls.e2e-spec.ts`):** `method=IRV` returns IRV variant with
      `rounds` and `standings`
- [ ] **API e2e (`polls.e2e-spec.ts`):** unsupported `method` returns `400`
- [ ] **Shared/web tests (Vitest):** method selector wiring, one-method-at-a-time
      rendering, method-preserving Results/Details navigation and
      method-specific behavior (Borda vs IRV)
- [ ] **Manual:** with `make web` + `make api`, switch methods on the results
      page, open Details from IRV and return back while preserving `method=IRV`,
      and verify Borda breakdown flow remains intact
- [ ] **Mobile:** Chromium mobile emulation at 320 and 375 px on a 10-option
      poll with ID-6's long-content options and enough ballots for several IRV
      rounds. The two Mobile checks pass; the PR includes 320 px screenshots of
      IRV Results and IRV Details

### Out of Scope (tracked separately)

- Condorcet method implementation and explanation → ID-9
- Side-by-side or “different winner” method comparison → ID-10
- Persisted per-poll counting-method configuration (`Poll.countingMethods`)
- Non-strict ballots (ties/partial/pairwise) → ID-14/ID-15 and future pairwise
  work

### Readiness Decisions

- Accepted by the owner: results-method selection is query-param based
  (`method=BORDA|IRV`), omitted method defaults to BORDA, unsupported methods
  return `400`, and the UI provides a minimal BORDA/IRV selector without doing
  ID-10
- Accepted by the owner: IRV builds complete standings by elimination rounds,
  does not stop on first-choice majority, and uses rank-profile tie-break as
  specified above
- Accepted by the owner: `rounds` records only elimination decisions and a
  terminal full tie, with no synthetic round for the sole remaining candidate;
  `standings` is sorted by `placeFrom`, then `option.order`; zero ballots
  assign no places (`winners`, `rounds` and `standings` are empty,
  `totalBallots: 0`)
- Accepted by the owner: the 8 fixtures above are mandatory domain tests for
  implementation
- Accepted by the owner: IRV Details extends
  `/poll/:id/results/options/:optionId` and preserves `method=IRV` when
  navigating between Results and Details
- Accepted by the owner: ID-8 does not persist or update `Poll.countingMethods`
- Accepted by the owner in the 2026-10-19 backlog sweep: the method selector and
  the IRV views follow the ID-6 mobile contract, like ID-19's Details view. How
  rounds and standings fit a narrow screen is an implementation choice, settled
  in the implementation PR and its review
- No architectural or product questions remain open for ID-8.

---

## ID-43 Guard prod-deploy same SHA

Production tooling fix from Issue #92. A manual `make prod-deploy` of the SHA
that `current.env` already records redeploys that release without losing the
rollback target: `previous.env` keeps naming the release before it, and
`current.env` keeps its release tag. Deploys of any other SHA, the
tag-triggered release (ID-42), `make prod-rollback` and the `tag` command stay
unchanged. The change reaches the VPS with the next ordinary release.

### Scope

- [ ] When `RELEASE_SHA` equals the `RELEASE_SHA` of `current.env`,
      `make prod-deploy` redeploys that release through the existing
      `release.deploy` sequence and its confirmations: images checked (reused
      when they exist), web and API stopped, one migration, API then web
      started, internal and public verification, promotion
- [ ] Such a redeploy never writes `previous.env`: it stays byte-identical, or
      absent if there was none, whether the redeploy succeeds or fails
- [ ] A successful redeploy promotes the release with the `RELEASE_TAG` that
      `current.env` held, an empty one included, and with the new
      `DEPLOYED_AT`, `SMOKE_POLL_ID` and image identity of this run, as any
      verified deployment records them
- [ ] A failed redeploy leaves `current.env` byte-identical. As after any failed
      deployment, the release it names may now be stopped or running
      unverified (`docs/production.md`, section 4)
- [ ] Before `HOST VERIFIED` is asked, and before anything is stopped, built or
      written, `make prod-deploy` prints a notice that the release is already
      current, with its tag when it has one, and that `previous.env` stays the
      rollback target, naming its tag and SHA, or that no previous release
      exists
- [ ] A deploy of any other SHA behaves as today: `previous.env` receives the
      verified `current.env` before downtime, and the candidate is promoted
      with an empty `RELEASE_TAG` for the `tag` command to fill
- [ ] The tag-triggered `release` action, `make prod-rollback` and the `tag`
      command are unchanged; the `release` action still deploys nothing for
      the same tag and SHA (ID-42)
- [ ] `docs/production.md` describes the redeploy of the current SHA where
      section 4 lists the deployment steps and where section 7 explains
      `previous.env` and the rollback target

### Verification

Python unit tests in `scripts/production/test_production.py`, which `pnpm test`
runs, with the existing fakes:

- [ ] With `current.env` at a tagged SHA X and `previous.env` at P, a
      successful redeploy of X keeps `previous.env` byte-identical, promotes X
      with its tag and the new smoke poll in the usual stage order, and
      `rollback_target()` still returns P
- [ ] With no `previous.env`, a redeploy of X creates none
- [ ] A redeploy that fails at the build, migration or public-verification
      stage leaves both manifests byte-identical
- [ ] The notice is printed before `HOST VERIFIED` is asked, and names the tag
      and the rollback target, or says that no previous release exists
- [ ] The existing tests of a deploy of a new SHA, the manifest transitions and
      the tag-triggered release pass unchanged

Other checks:

- [ ] **Manual, recorded in the PR:** the reproduction from the Baseline, run on
      `main` and on the branch, shows `previous.env` overwritten and
      `RELEASE_TAG` emptied on `main`, and both preserved on the branch
- [ ] `make verify`, `make prod-check` and `make prod-smoke` pass, as required
      for a production tooling change; CI `checks` and `containers` are green

### Baseline on `main`

Verified during readiness at `40d28db`:

- `ReleaseState.prepare()` in `scripts/production/core.py` copies `current.env`
  to `previous.env` unconditionally, and `release.deploy` calls it after the
  images pass, before web and API stop. The manual `deploy` action passes no
  release tag, so `release.deploy` promotes the candidate with an empty
  `RELEASE_TAG`
- Reproduced with the real `release.deploy`, the fakes of `SequenceTests` and a
  temporary state directory holding `current.env` at a `v0.2.0` SHA and
  `previous.env` at a `v0.1.0` SHA: a deploy of the current SHA leaves
  `previous.env` with the `v0.2.0` manifest, `current.env` with an empty
  `RELEASE_TAG`, and `rollback_target()` pointing at the running release. A
  following `make prod-rollback` would restore the release that is already
  running, and a re-run of the `v0.2.0` release would be refused
  (`already current as an untagged release`) until the `tag` command restores
  the tag
- `check_source` deploys only the checked-out commit (`HEAD` must equal
  `RELEASE_SHA`), and the release wrapper leaves the production checkout
  detached at the released SHA. A manual `make prod-deploy` on the VPS that
  does not switch the checkout first is therefore a deploy of the current SHA
- The tag-triggered path is unaffected: `release_plan` returns `current` for the
  same tag and SHA, and `run_release` returns before `preflight` and
  `release.deploy`
- The "Tag-triggered releases" ADR in `docs/06-decisions.md` keeps
  `make prod-deploy` for the first deployment, host, firewall, Caddy,
  proxy-trust and infrastructure changes and break-glass recovery. Without a
  new commit, such a run can only use the current SHA
- `make prod-smoke` drives Compose directly and uses neither `ReleaseState`
  nor `release.deploy`, so the manifests are covered by the Python unit tests,
  as for ID-42
- ID-43 changes tooling, not production state. The ID-42 evidence records
  `current.env` at `v0.2.0` and `previous.env` at `v0.1.0`; if a manual deploy
  of the current SHA has run on the VPS since, `previous.env` already names
  `v0.2.0` until the next tagged release replaces it

### Out of Scope (tracked separately)

- A manual deploy of any other SHA, an older one included, keeps the behaviour
  that ID-42 preserved for the manual commands (ID-42, Unattended deployment);
  no change is planned

### Readiness Decisions

- Accepted by the owner on 2026-10-22: a manual `make prod-deploy` of the SHA
  that `current.env` records stays allowed. It redeploys that release without
  writing `previous.env`, keeps the `RELEASE_TAG` of `current.env`, and prints
  a notice before `HOST VERIFIED`. The manual path stays usable for what the
  ADR assigns to it, which without a new commit can only run on the current SHA
- Not chosen: the same redeploy behind an extra typed `REDEPLOY <sha>`
  confirmation, which would also stop an accidental redeploy (a short web and
  API restart with no loss of state) at the cost of one more prompt on a rarely
  used path; and refusing the deploy, which would leave no tool to recreate the
  running release and would need a new `main` commit before a host or firewall
  change could be re-checked
- Settled during readiness, open to review in this PR:
  - no production run is part of ID-43. As AGENTS.md requires for production
    tooling changes, the unit tests, `make prod-check` and `make prod-smoke`
    verify it, and ID-43 moves to `Done` in its implementation PR
  - the backlog Notes state the chosen behaviour instead of "Refuse or warn"
- Implementation choices, settled in the implementation PR and its review:
  where the same-SHA rule lives (`ReleaseState.prepare`, `release.deploy` or
  the CLI) and how the tag is carried over; the notice's wording; test names
  and structure; the wording of the `docs/production.md` updates
- Documentation: `docs/production.md` in the implementation PR. No ADR change:
  the "Tag-triggered releases" ADR already assigns these uses to the manual
  path. Feature pull requests do not edit `CHANGELOG.md`; Prepare release
  drafts it (`docs/07-process.md`)
- No architectural or product questions remain open for ID-43.

---

## ID-11 Add PWA support

Make the web app installable, on a phone's home screen or as a desktop app,
with a web app manifest, icons and page metadata, and no service worker. The
installed app opens the create page in its own window and, like the website,
needs the network. An interim name and icon replace the Vite scaffold's tab
title and favicon until ID-45 settles the branding, and a few links replace the
browser navigation that the app window lacks. No API, shared-package, storage,
Caddy or release-tooling change; it reaches production with the next ordinary
release.

### Scope

- [ ] `index.html` links a web app manifest: `name` and `short_name` are
      `Ranking Vote`, `start_url` and `scope` are `/`, `display` is
      `standalone`, the icons include 192×192 and 512×512 px PNGs, and
      `prefer_related_applications` is absent. This meets Chrome's
      installability criteria (see the Baseline)
- [ ] The icon is a new, simple interim icon, not the Vite logo. It also
      replaces the Vite favicon, and `index.html` links it as an
      `apple-touch-icon` for iOS, so the tab, the install dialog and the home
      screen show the same icon
- [ ] The tab title is `Ranking Vote` instead of `web`
- [ ] No service worker is registered and nothing is cached for offline use.
      Without network the installed app behaves like a browser tab: the
      browser's offline page, or the existing error and Retry states once a
      page has loaded

### Navigation in the app window

The window of an installed app has no address bar, Back or Reload; Android
keeps its system Back. These links keep the main flows reachable there:

- [ ] "Poll created" links to the new poll's vote page (`/poll/:id`) beside
      the share link
- [ ] The vote page and the results page link to `/` to create a new poll, in
      their loaded states, the zero-ballot results included
- [ ] Unchanged: Details links back to its results page, "Poll not found" links
      to `/`, and the share link with Copy, the vote-submitted banner and the
      redirect of an already-voted poll to its results stay as they are
- [ ] The new links follow the ID-6 contract: from 320 CSS px no page needs
      horizontal scrolling and each link is at least 24×24 CSS px; at 1280 px
      every page keeps its current structure

### Packaging and production

- [ ] The web image serves the manifest and its icons as files. Hashed
      `/assets/` stay immutable; the manifest and other unhashed files are not
      cached immutably, like `favicon.svg` today
- [ ] Caddy, both Compose files and the release tooling are unchanged. The root
      still serves `<div id="root"></div>` and its `/assets/` scripts, so the
      web healthcheck and `probe.smoke()` keep passing
- [ ] `probe.smoke()` gets no manifest or icon check: `make prod-rollback` runs
      it from the current tooling against the previous release's images, so a
      rollback to a release without a manifest, such as `v0.2.0`, still
      verifies

### Verification

- [ ] **Web tests (Vitest):** the manifest has the members above, every icon
      it lists exists as a PNG of its declared size, and `index.html` links the
      manifest and the `apple-touch-icon` and has the title `Ranking Vote`
- [ ] **Web tests (Vitest):** "Poll created" links to `/poll/:id`, and the
      loaded vote and results pages, with ballots and without, link to `/`
- [ ] **Container smoke:** `make container-smoke` follows the manifest link in
      the served `index.html` and requires `200` with JSON that names
      `Ranking Vote`, `200` with `Content-Type: image/png` for each icon it
      lists, and no immutable caching of the manifest. A missing manifest or
      icon, which nginx answers with `index.html`, fails it
- [ ] **Installability (Chromium, DevTools protocol):** in a non-incognito
      profile, `Page.getInstallabilityErrors` returns no errors at `/` of the
      production build (`make web` or `make stack-up`), and
      `Page.getAppManifest` reports no manifest errors. The same check on a
      build of `main` before the change returns `no-manifest`, which shows it
      can fail
- [ ] **Manual (`verify-app`):** against `make web` and `make api`, create a
      poll, open it from "Poll created", vote, and go from the results to `/`;
      the tab shows `Ranking Vote` and the new icon. With mobile emulation at
      320 CSS px, measured as in ID-6, the changed pages need no horizontal
      scrolling and the new links are at least 24×24
- [ ] **Evidence** in the PR description: the installability results, the icon
      at its sizes for the owner's approval, and screenshots of "Poll
      created", the vote page and the results page at 320 and 1280 px
- [ ] `make verify` and `make container-smoke` pass; CI `checks` and
      `containers` are green

Recommended, not required for Done: after the next release, a spot check on a
real Android phone with Chrome (install; the name and icon; the app opens `/`
in its own window; create, open, vote, results and a new poll) and on an iPhone
(Safari: Share → Add to Home Screen; the same loop). Installation needs HTTPS,
so a LAN preview over `http` cannot show it.

### Documentation

- [ ] `docs/06-decisions.md`, Mobile Strategy: the web app is installable
      without a service worker (ID-11), and why
- [ ] `docs/05-architecture.md` no longer lists PWA under Future Extensions
- [ ] `docs/08-known-limitations.md`, Mobile Support: installable, with no
      offline mode; on iOS the installed app keeps its storage apart from
      Safari's, so `voted_poll_ids` is not shared and one person can vote once
      in each
- [ ] `docs/03-ux-flow.md` shows the new links: open the created poll, and
      create a new poll from the vote and results pages
- [ ] `docs/11-testing-strategy.md`, Containerization: the smoke check covers
      the manifest and icons
- [ ] `apps/web/README.md` mentions the manifest and icons

### Out of Scope (tracked separately)

- Offline mode, a service worker, push notifications, background sync and
  other PWA capabilities such as a share target or app shortcuts — not
  planned; a future need starts as a new Issue
- An in-app install button or install instructions — not planned; browsers'
  own install UI only
- The final name, logo, favicon and colours → ID-45, which may replace the
  interim ones
- Refreshing results without the browser's Reload → ID-20
- A native mobile app — deferred by `docs/06-decisions.md` (Mobile Strategy)
- Duplicate-vote protection shared by Safari and the installed app on iOS: the
  platform keeps their storage apart, and server-side protection is on the
  Post-MVP list below
- Unrelated cleanup elsewhere in `apps/web`, such as the unused scaffold files

### Baseline on `main`

Verified during readiness at `1a4e44a`:

- `apps/web` has no manifest, service worker or PNG icon. `index.html` sets the
  tab title `web` and links the Vite logo as `favicon.svg`; `public/icons.svg`
  is unused
- "Poll created" shows only the share link. The vote and results pages link
  nowhere outside their poll, Details links back to its results, and only
  "Poll not found" links to `/`
- nginx caches `/assets/` immutably and answers every other path with
  `no-cache` and the SPA fallback, so a missing root file returns `200` with
  `index.html`. The upstream nginx `mime.types` has no `.webmanifest` entry, so
  a manifest goes out as `application/octet-stream`. `make container-smoke`
  checks the root, a nested route, the cache policy and `favicon.svg`;
  `probe.smoke()` checks the root HTML, its `/assets/` scripts and the baked
  API URL
- `make prod-rollback` verifies a rollback with `probe.smoke()` from the
  current tooling against the previous release's images
- Production is served over HTTPS at `https://rankvote.avshukan.com`, with the
  API on the same origin under `/api/v1`. Installation needs HTTPS or
  `localhost`
- Chromium 149, `Page.getInstallabilityErrors` in a non-incognito profile: a
  production build of `main` returns `no-manifest`. The same build with a
  manifest (`name`, `start_url`, `scope`, `display: standalone`, 192 and 512 px
  PNG icons) served as `application/octet-stream`, and no service worker,
  returns no errors. A pass-through service worker changes nothing
- Chrome's [installability criteria](https://web.dev/articles/install-criteria):
  HTTPS; a manifest with `name` or `short_name`, 192 and 512 px icons,
  `start_url`, a `display` of `fullscreen`, `standalone`, `minimal-ui` or
  `window-controls-overlay`, and no `prefer_related_applications`; no service
  worker. Installing from the browser menu has needed no fetch handler since
  Chrome 108 on Android and 112 on desktop
- iOS 26 opens every site added to the Home Screen as a web app by default. An
  iOS home-screen web app keeps its storage apart from Safari's
  ([WebKit bug 181849](https://bugs.webkit.org/show_bug.cgi?id=181849))

### Readiness Decisions

- Accepted by the owner on 2026-10-22:
  - installation only: a manifest, icons and page metadata, with no service
    worker. Offline mode, push, background sync and other PWA capabilities are
    not planned
  - the interim name `Ranking Vote` and a new simple icon, which also replace
    the tab title `web` and the Vite favicon. The owner approves the icon in
    the implementation PR's review; ID-45 may replace both
  - `display: standalone`, with links from "Poll created" to the poll and from
    the vote and results pages to `/`, under the ID-6 contract
  - browsers' own install UI only
  - required verification: Vitest, `make container-smoke`, the Chromium
    installability check and the manual `verify-app` flow. A real-device check
    after a release is recommended, not required for Done
- Not chosen:
  - a service worker for an offline app shell: the main flows need the network
    anyway, users would see a release only after the worker updates, and a
    rollback to an image without the worker would leave it serving the cached
    newer app, because nginx answers its update check with `index.html`
  - offline data or a ballot queue, which would be a `Design` question: result
    freshness, rate limits and duplicate votes
  - waiting for ID-45's branding, which would block ID-11 behind ID-45's spike
  - `standalone` without the links, which leaves dead ends, and `minimal-ui`,
    which Safari does not support
  - an in-app install button, which only Chromium could show
- Settled during readiness, open to review in this PR:
  - the separate iOS storage stays within the soft duplicate-vote protection
    accepted in `docs/06-decisions.md`; it is documented, not solved
  - `probe.smoke()` gets no manifest check, so rollbacks keep verifying
- Implementation choices, settled in the implementation PR and its review: a
  static manifest with no new dependency, its file name and further members;
  how the icon is drawn and rasterised, and further icons such as a maskable
  one; the colours, taken from the current UI; whether nginx maps
  `.webmanifest` to `application/manifest+json`; the links' wording and
  placement; how the smoke script reads the manifest; test names and
  structure; the documentation wording
- Documentation: as listed above. Feature pull requests do not edit
  `CHANGELOG.md`; Prepare release drafts it (`docs/07-process.md`)
- No architectural or product questions remain open for ID-11.

---

## ID-24 `pnpm dev` orphans the API

Developer tooling fix. Stopping the API's watch-mode dev server must not leave
`node dist/main` running on the API port. Readiness corrected the trigger: a
Ctrl+C in a terminal stops everything, and the app is left behind when the stop
signal reaches only the top process, as `kill <pid>` or a tool that signals a
single process does. The fix upgrades `@nestjs/cli` within major 11 to the
upstream release that forwards the signal to the app, guarded by a regression
test. The API's code is unchanged; the same CLI also runs `nest build` for the
API image, so the container checks apply.

### Scope

- [ ] `@nestjs/cli` in `apps/api` is upgraded within major 11 to a release
      whose `nest start` forwards `SIGINT` and `SIGTERM` to the app and exits
      after it: 11.0.22 or later, the latest 11.x when implemented (11.0.24 at
      readiness). The specifier's floor excludes 11.0.21 and older
- [ ] `SIGINT` or `SIGTERM` sent only to the top process of `make api`
      (`pnpm --filter @rank-vote/api dev`) or of root `pnpm dev` stops
      `node dist/main` within seconds; no process of the API's tree keeps
      running, and the API port is free
- [ ] Ctrl+C in a terminal still stops `make api` and root `pnpm dev`
      completely
- [ ] `apps/api/src` is unchanged. A forwarded `SIGTERM` now reaches the app,
      which shuts down as ID-35 specifies

### Verification

- [ ] **Automated (`node:test`, run by `pnpm test`):** a test under `scripts/`
      starts `pnpm --filter @rank-vote/api dev` on a free port with a dummy
      `DATABASE_URL`, waits until the port accepts connections, sends `SIGTERM`
      to the top process only, and requires the app process to exit and the
      port to be free within a deadline. A second case does the same with
      `SIGINT`. The test stops its whole process tree even when an assertion
      fails
- [ ] **The test catches the defect:** run before the upgrade, with 11.0.21, it
      fails on the surviving app; the output is recorded in the PR
- [ ] **Manual, recorded in the PR:** in a terminal, Ctrl+C stops `make api`
      and root `pnpm dev` completely, and `kill -TERM` of root `pnpm dev`'s top
      process leaves no `node dist/main`:
      `lsof -nP -iTCP:3000 -sTCP:LISTEN` prints nothing
- [ ] `make verify` passes; CI `checks` and `containers` are green

### Documentation

- [ ] `docs/11-testing-strategy.md`, Repository Tooling: the dev-server stop
      test, and that it guards an upstream fix that was reverted once before

### Out of Scope (tracked separately)

- A sibling killed by a signal under root `pnpm dev` (`kill -9`, the OOM
  killer): pnpm exits at once without stopping its other children, so no
  signal reaches the CLI. `make down` (README, Stopping and Restarting) frees
  the ports; no change is planned
- A stop signal that lands during a watch-mode restart: in the 11.0.24 code the
  restart path can start a new app after the signal. Derived from the code, not
  reproduced; `make down` recovers; no change is planned

### Baseline on `main`

Verified during readiness at `bb2b436`, on macOS with Node 22.22.2, pnpm 11.11.0
and `@nestjs/cli` 11.0.21 — the pnpm and CLI versions of 2026-08-20, when ID-24
was filed:

- `make api` runs `pnpm --filter @rank-vote/api dev`, which is
  `nest start --watch`; root `pnpm dev` runs every package's `dev` in parallel.
  pnpm starts the CLI without a shell in between, the CLI starts
  `node --enable-source-maps dist/main`, and all of them share the job's
  process group
- Reproduced under a pseudo-terminal whose session leader outlives the job, as
  an interactive shell does:
  - Ctrl+C sends `SIGINT` to the whole foreground group and stops `make api`
    and root `pnpm dev` completely. The original note, "Ctrl+C leaves
    `node dist/main` on 3000", did not reproduce
  - `SIGINT` or `SIGTERM` to the top process only — root `pnpm dev`, the pnpm
    of `make api`, or a bare `nest start --watch` — leaves `node dist/main`
    reparented to PID 1 and listening on port 3000. The report that filed
    ID-24 describes the next run failing with `EADDRINUSE`
  - the cause: the 11.0.21 CLI kills the app only from `process.on('exit')`,
    which Node skips when an unhandled signal ends the process, and pnpm
    passes a signal on to its direct children only
  - under root `pnpm dev`, `kill -9` of vite makes pnpm exit at once and leaves
    the CLI, the shared package's `tsc --watch` and `node dist/main` running. A
    plain `kill` of vite (exit 143) makes pnpm stop every child, as README and
    `verify-app` describe
  - Claude Code's `TaskStop` on a background
    `pnpm --filter @rank-vote/api dev` stops the whole process group and
    leaves nothing behind
  - `make down` stops only the listeners: the pnpm and the CLI of a live
    `make api` keep running
- A pseudo-terminal harness in which pnpm itself leads the session hides the
  orphan: its exit sends `SIGHUP` to the whole foreground group. A process
  spawned with `detached: true` has no controlling terminal, so a `node:test`
  harness is not affected
- Upstream, nestjs/nest-cli#3422 (merged 2026-05-01, released in 11.0.22) makes
  `nest start` forward `SIGINT` and `SIGTERM` to the app and exit after it. An
  earlier version of the fix (nestjs/nest-cli#3313, nestjs/nest-cli#3338) was
  reverted in 11.0.20 and 11.0.21. Between 11.0.21 and 11.0.24 the CLI's direct
  dependencies change only `@angular-devkit/*` 19.2.24 → 19.2.27 and `webpack`
  5.106.0 → 5.106.2
- A spike outside the repository ran the 11.0.24 CLI against `apps/api`. An
  external `nest` binary hands off to the project's own
  `node_modules/@nestjs/cli`, so the spike disabled that hand-off. `SIGTERM` or
  `SIGINT` to the top process, bare and under
  `pnpm --filter @rank-vote/api exec`, and Ctrl+C left nothing running and
  freed port 3000
- The API starts and listens with PostgreSQL stopped, so a test needs only a
  dummy `DATABASE_URL`

### Readiness Decisions

- Accepted by the owner on 2026-10-23:
  - ID-24 fixes the app left behind when the stop signal reaches only the top
    process of `make api` or root `pnpm dev`. The two cases under Out of Scope
    are excluded, with `make down` as their recovery and no follow-up Issue
  - the fix is the `@nestjs/cli` upgrade within major 11, guarded by the
    automated test in `pnpm test`, which adds an estimated 15 seconds to CI
    `checks`
- Not chosen:
  - a repository supervisor for root `pnpm dev` that stops every child when
    one dies: more code for a rare case
  - a repository wrapper around `nest start --watch` that stops the whole
    process group: independent of upstream and covering the restart case too,
    but code to maintain where an upstream fix exists
  - cancelling ID-24: Ctrl+C and `TaskStop` already stop cleanly and
    `make down` exists, but a surviving app keeps serving old code on port
    3000
  - `@nestjs/cli` 12, a major upgrade that ID-24 does not need
- Settled during readiness, open to review in this PR:
  - the backlog Notes state the verified trigger; Title and Level stay
  - the automated test covers the API's `dev` script, which root `pnpm dev`
    runs too. Root `pnpm dev` itself and Ctrl+C are manual checks, because root
    `pnpm dev` also starts the web dev server on port 5173
  - no README change: `make down` stays the documented recovery, and its
    wording still holds for the excluded cases
- Implementation choices, settled in the implementation PR and its review: the
  test's file name; how it finds the app process, for example by the PID in
  Nest's `[Nest] <pid>` log prefix; its deadlines; whether its build output is
  kept apart from `apps/api/dist`; the exact 11.x release and how the floor is
  written; the documentation wording
- Documentation: as listed above. No ADR: a patch-level upgrade of a
  development tool records no decision. Feature pull requests do not edit
  `CHANGELOG.md`; Prepare release drafts it (`docs/07-process.md`)
- No architectural or product questions remain open for ID-24.

---

## ID-46 Explain voting methods

Users do not know what Borda count, IRV and Condorcet mean (Issue #107). The
web app gets a help section at `/faq`: a table of contents and one short
article per counting method, including the methods the app does not offer yet.
The results, vote and create pages link to it. ID-19's breakdown explains one
option's Borda score; these articles explain the methods themselves. Web only:
no API, shared-package, storage, nginx or Caddy change.

### Routes and table of contents

- [ ] `/faq` is the table of contents. `/faq/` opens the same page
- [ ] Articles have flat addresses under the same root: `/faq/borda`,
      `/faq/irv` and `/faq/condorcet`. Later help articles join `/faq/<slug>`
      the same way; ID-46 adds only these three
- [ ] The table of contents groups the three articles under a "Voting methods"
      heading, each with its title, a one-line summary and a link to the
      article. It also links to `/` to create a poll
- [ ] Adding an article is one new entry in the list the table of contents and
      the routes are built from
- [ ] Public like the rest of the app: every address opens directly, with no
      poll, vote or prior page
- [ ] `/faq/<unknown>` shows the shared `NotFound` with article-specific copy,
      no Retry. `/faq/borda/extra` still reaches the generic not-found page
      (#18)

### Articles

- [ ] Each article shows its title, the explanation, a link to the English
      Wikipedia article ([Borda count](https://en.wikipedia.org/wiki/Borda_count),
      [Instant-runoff voting](https://en.wikipedia.org/wiki/Instant-runoff_voting),
      [Condorcet method](https://en.wikipedia.org/wiki/Condorcet_method)) that
      opens in a new tab, and a link to `/faq`
- [ ] Opened from a poll's results page, an article also links back to that
      results URL, query included. Opened directly, it links to `/faq`, from
      where `/` is one step away. No article is a dead end in an installed app
      window (ID-11)
- [ ] Copy is in English, like the rest of the UI
- [ ] Each article aims to fit one 375×667 CSS px screen, from its title to the
      Wikipedia link. A short example with ballots is included only if it fits.
      This is a target judged in review, not a failing check
- [ ] **Borda** matches the shipped rules (#4, `docs/glossary.md`): with `N`
      options, place `r` on a ballot is worth `N − r` points; points add up
      over all ballots; the highest total wins, and equal totals give several
      winners. It mentions that a score on the results page opens its
      breakdown (ID-19)
- [ ] **IRV** matches ID-8's accepted rules: each round eliminates the option
      with the fewest first choices, and its ballots move to their next choice;
      counting continues until every option has a place, so a majority does not
      stop it and does not change the winner; in a tie for fewest, the tied
      option with the fewest second places goes, then third places are
      compared, and so on; options still tied leave together, and if all
      remaining options stay tied they share the top place. It says that this
      differs from the Wikipedia article in counting to a full ranking and in
      its tie rules
- [ ] **Condorcet** explains the principle only: every pair of options is
      compared by how many voters rank one above the other; an option that
      beats every other option is the Condorcet winner; with some ballots no
      option does, for example when A beats B, B beats C and C beats A. It does
      not say how the app will choose a winner then; that is decided in ID-9

### Methods not available yet

- [ ] A method the app does not count yet carries a "Not available yet" label
      in the table of contents and on its article. At ID-46 these are IRV and
      Condorcet, unless ID-8 has shipped
- [ ] The label is derived, not hard-coded per article: the web maps each
      `method` of `PollResultsResponseDto` to its article, and an article with
      no results variant mapped to it carries the label. The map is typed over
      every variant of the union, so a new results variant without an article
      fails `pnpm typecheck`, and mapping it removes the label
- [ ] If ID-8 ships before ID-46, the IRV article has no label and IRV results
      link to `/faq/irv`. ID-8's criteria are unchanged either way

### Entry points

- [ ] **Results:** in their loaded states, the zero-ballot one included, the
      results page names the counting method of the response and links to its
      article. Today that is Borda count and `/faq/borda`. The winner badge,
      the score table and its breakdown links are unchanged
- [ ] **Vote:** the vote page links to the article of the default results
      method, Borda count (`/faq/borda`), beside the ranking instructions and
      outside the sortable list. Following the link does not discard a ranking
      in progress
- [ ] **Create:** the create page links to `/faq`
- [ ] The Details view (ID-19) and the not-found pages are unchanged
- [ ] The new links and pages follow the ID-6 contract: from 320 CSS px no page
      needs horizontal scrolling (`document.documentElement.scrollWidth <= W`
      at 320 and 375 px), article text wraps, and each link is at least 24×24
      CSS px. Touch drag on the vote page still starts after a press and hold

### Verification

- [ ] **Web tests (Vitest):** `App` routing for `/faq`, `/faq/`, each article,
      an unknown slug and `/faq/borda/extra`; the table of contents lists the
      three articles, and the label is on exactly the articles no results
      variant maps to, the same set on each article page. The expectation
      follows the variants that exist, not a fixed list: IRV and Condorcet
      while Borda is the only one, Condorcet alone once ID-8 has shipped. Each
      article has its Wikipedia link and its links back; the results page
      links to the article of its `method`, with ballots and without; the vote
      and create pages link as above; following the vote page's link keeps the
      ranking
- [ ] **Manual (`verify-app`):** against `make web` and `make api`: from the
      create page open `/faq` and an article; vote on a seeded poll and open
      the vote page's link without losing the ranking; on the results open the
      Borda article and return to the same results
- [ ] **Mobile:** Chromium mobile emulation at 320 and 375 px. The ID-6 checks
      pass on `/faq`, each article and the changed pages
- [ ] **Evidence** in the PR description: a 375×667 screenshot of each article
      and a 320 px screenshot of `/faq`
- [ ] `make verify` passes; CI `checks` is green

### Documentation

- [ ] `docs/03-ux-flow.md`: the FAQ links from the create, vote and results
      pages, and the help section at `/faq`
- [ ] `apps/web/README.md`: the FAQ routes and feature folder
- [ ] `docs/backlog.md` moves ID-46 to `Done`

### Out of Scope (tracked separately)

- Completing the Condorcet article with ID-9's rule for ballots without a
  Condorcet winner, and linking Condorcet results to it → ID-9. Its label goes
  with the mapping above
- Comparing methods or advice on which one to pick → ID-10
- Articles for Schulze, Ranked Pairs or the future ballot formats (ID-14,
  ID-15) — written with those items, if they are planned
- Other help articles, such as anonymity or changing a vote — each starts as a
  new Issue
- A page shell, global navigation or FAQ search, and the visual design → ID-45
- Translations — not planned; the UI is English only

### Baseline on `main`

Verified during readiness at `04fcb68`:

- The UI never names the counting method. The results page shows the winner,
  the score table, score links to the Details view and the ballot count; the
  vote page has one line of ranking instructions; nothing links to an
  explanation
- Routes: `/`, `/poll/:id`, `/poll/:id/results`,
  `/poll/:id/results/options/:optionId` and the `*` catch-all. There is no page
  shell, header or footer
- `PollResultsResponseDto` is discriminated by `method` and has only the Borda
  variant. `CountingMethod` already lists `IRV`, `CONDORCET`, `SCHULZE` and
  `RANKED_PAIRS`, so the enum alone cannot tell which methods are counted
- nginx answers every path outside `/assets/` with the SPA fallback, so `/faq`
  routes need no server change
- ID-8 (`Ready`) counts IRV to a full ranking with rank-profile tie-breaks,
  unlike the stop-at-majority IRV of the Wikipedia article. ID-9 (`—`) has not
  decided what happens without a Condorcet winner
- The ballot form keeps its ranking in component state only, so leaving the
  vote page in the same tab discards a ranking in progress
- ID-11 (`Ready`) adds links to `/` on the vote and results pages; both items'
  links coexist there

### Readiness Decisions

- Accepted by the owner on 2026-10-23:
  - help articles live under one `/faq` root, with the table of contents at
    `/faq`, so later help articles can join it
  - flat article addresses `/faq/borda`, `/faq/irv` and `/faq/condorcet`
  - entry points: the results page links to the article of its method, the
    vote page to a method article, the create page to `/faq`
  - methods not available yet carry a "Not available yet" label; the Condorcet
    article explains the principle only, and ID-9 completes it
  - ID-8's criteria stay unchanged
  - a separate readiness pull request before implementation
- Not chosen:
  - one `/faq` page with a section per method: a long page on a phone, and
    anchors need scroll handling in a single-page app
  - a hint on the results page only: too short for the explanations, and no
    place for methods not available yet
  - nested addresses such as `/faq/methods/borda`: a subsection pays off only
    with its own page, and a later move is a client-side redirect away
  - no label on methods not available yet, which would send users looking for
    them in the app
  - a rule in ID-8's criteria for the IRV link and label
  - readiness and implementation in one pull request
- Settled during readiness, open to review in this PR:
  - the label and the results link come from one map typed over the results
    union, so a new variant cannot ship without its article and drops its
    label by mapping it. This closes the IRV gap without changing ID-8
  - a ballot is not tied to a method, so the vote page links to the default
    results method's article, Borda count
  - the vote page's link must not discard a ranking in progress
  - English copy and English Wikipedia articles; the IRV article states how it
    differs from Wikipedia's
  - one 375×667 screen per article is a target, not a hard limit
- Implementation choices, settled in the implementation PR and its review:
  component, file and folder names; how articles are stored and rendered; the
  copy, summaries and link wording; where the links sit on each page; how an
  article knows the results URL it was opened from; how the vote page's link
  keeps the ranking, for example by opening in a new tab; test names and
  structure; the documentation wording
- Documentation: as listed above. No ADR: static help pages in the existing
  router record no decision. Feature pull requests do not edit `CHANGELOG.md`;
  Prepare release drafts it (`docs/07-process.md`)
- No architectural or product questions remain open for ID-46.

---

## ID-25 Unify eslint and TS majors

Developer tooling refactor. Every workspace package — root, `apps/api`,
`apps/web` and `packages/shared` — lints with ESLint 10 and compiles with
TypeScript 6.0, and every dev tool that two or more packages declare takes its
version from one pnpm catalog that a test guards. Application code and compiled
output stay unchanged. The same compiler builds `packages/shared` and the API
inside the images, so the container checks apply. The decision is recorded in
`docs/06-decisions.md`, Toolchain Versions.

### Scope

- [ ] Root, `apps/api`, `apps/web` and `packages/shared` declare `eslint` and
      `@eslint/js` at major 10 and `typescript` at 6.0. `typescript-eslint`
      stays at major 8, whose releases support `typescript` below 6.1
- [ ] The lockfile resolves one version each of `eslint`, `@eslint/js`,
      `typescript` and `typescript-eslint` for all four packages, with one peer
      variant of `typescript-eslint`. A `typescript` 5.9 may remain only as a
      dependency of `@nestjs/cli` 11 itself, which compiles with the project's
      `typescript`
- [ ] `pnpm-workspace.yaml` has a default `catalog` holding the dev tools that
      two or more packages declare: `@eslint/js`, `eslint`, `typescript`,
      `typescript-eslint`, `prettier`, `@types/node`, `globals` and `vitest`.
      Every package declares them as `catalog:`, and a tool that one package
      uses keeps a plain specifier. `prettier`, `@types/node`, `globals` and
      `vitest` keep their current major. pnpm keeps its default catalog mode
- [ ] A `node:test` under `scripts/`, run by `pnpm test`, fails when the
      manifest of any workspace package, including one added later, declares a
      cataloged tool with a specifier other than `catalog:`. The failure names
      the package, the tool and the specifier
- [ ] TypeScript 6.0's deprecations and changed defaults are resolved in the
      `tsconfig` files, without `ignoreDeprecations`. The readiness probe needed
      four changes; see Baseline
- [ ] `apps/api` takes TypeScript 6.0's default `strict`; its explicit
      `noImplicitAny: false` and `strictBindCallApply: false` stay
- [ ] Unused lint packages are removed: root `@typescript-eslint/parser` and
      `@typescript-eslint/eslint-plugin`, which `typescript-eslint` provides,
      and `@eslint/eslintrc` in `apps/api`, which no config imports
- [ ] No lint rule is turned off, and no `eslint-disable`, `@ts-ignore` or
      `@ts-expect-error` is added to pass the checks. Source under `apps/*/src`
      and `packages/shared/src` is unchanged
- [ ] `apps/api/dist` and `packages/shared/dist`, built before and after, hold
      identical JavaScript

### Verification

- [ ] **Automated (`node:test`, run by `pnpm test`):** the catalog test checks
      the live manifests, and a case shows that a cataloged tool written with a
      plain specifier fails it
- [ ] **Manual, recorded in the PR:** `eslint --version` and `tsc --version`
      print the same ESLint 10 and TypeScript 6.0 releases in all four
      packages; `apps/api/dist` and `packages/shared/dist` (CommonJS and ESM)
      built on `main` and on the branch differ in no JavaScript file, comparing
      without source maps, declaration maps and build info;
      `pnpm --filter @rank-vote/shared add -D eslint@9` makes `pnpm test` fail
      on the catalog test; a plain `pnpm install` leaves `pnpm-lock.yaml`
      unchanged; `make api` compiles with no errors and the API answers, and
      root `pnpm dev` serves the web app
- [ ] `make verify` passes; CI `checks` and `containers` are green

### Documentation

- [ ] `docs/06-decisions.md`, Toolchain Versions: the status drops
      "implementation pending"
- [ ] `docs/05-architecture.md`, Monorepo: shared dev-tool versions live in the
      catalog in `pnpm-workspace.yaml`, guarded by the catalog test
- [ ] `docs/11-testing-strategy.md`, Repository Tooling: the catalog test

### Out of Scope (tracked separately)

- TypeScript 7, which `typescript-eslint`, `ts-jest` and `@nestjs/cli` cannot
  run yet — Issue #128
- NestJS 12 and `@nestjs/cli` 12, which need TypeScript 6 — Issue #129
- The API's `test:debug` script, which cannot start Jest on `main`, and the
  `ts-node` and `tsconfig-paths` that only it uses — Issue #130. ID-25 leaves
  them unchanged
- Dependencies outside the catalog keep their versions; `@nestjs/cli` moves
  within major 11 under ID-24

### Baseline on `main`

Verified during readiness at `ca04714`, on macOS with Node 22.22.2 and pnpm
11.11.0:

- `apps/web` resolves ESLint 10.4.0, `@eslint/js` 10.0.1 and TypeScript 6.0.3;
  root, `apps/api` and `packages/shared` resolve ESLint and `@eslint/js` 9.39.4
  and TypeScript 5.9.3. `typescript-eslint` 8.59.4 resolves in two peer
  variants. The split dates from the Phase 0 scaffold of 2026-05-22
- ESLint 9 reached end of life on 2026-08-06 (eslint.org/version-support), and
  npm marks 9.39.4 deprecated
- ID-25 was filed on 2026-08-20 for a local install that churned the lockfile.
  That no longer reproduces: a plain `pnpm install` on a fresh copy of `main`
  leaves `pnpm-lock.yaml` unchanged. CI installs with `--frozen-lockfile`
- `prettier` (3.8.3), `@types/node` (24.12.4), `globals` (17.6.0) and `vitest`
  (4.1.10) already resolve to one version wherever they are declared
- TypeScript 7.0.2 has been the npm `latest` since 2026-07-08. The newest
  `typescript-eslint`, 8.72.0, supports `typescript` below 6.1 and the newest
  `ts-jest`, 29.4.15, below 7. The TypeScript 7 package's main entry no longer
  exports the compiler API that `@nestjs/cli` calls
- `@nestjs/cli` 11 loads `typescript` from the project directory first, so
  `nest build` and `nest start` use the API's own TypeScript. The CLI's own
  `typescript` 5.9.3 serves its webpack type-checker, which the API does not
  use, and its schematics
- A probe on a copy of `main` outside the repository moved root, `apps/api` and
  `packages/shared` to ESLint 10.4.0, `@eslint/js` 10.0.1 and TypeScript 6.0.3:
  - the install raised no peer warnings and left one `eslint` and one
    `typescript-eslint` variant
  - `pnpm lint` reported nothing across 38 files in `apps/api` and 8 in
    `packages/shared`
  - TypeScript 6.0 needed four configuration changes and no source change. In
    `apps/api/tsconfig.json`: remove `baseUrl`, which is deprecated (TS5101)
    and which no import relies on; add `types: ["node", "jest"]`, because 6.0
    no longer loads every `@types` package; set `rootDir: "./"`, without which
    ts-jest fails every file with TS5011. In `packages/shared/tsconfig.json`:
    add `types: ["node"]` for `src/dist-exports.test.ts`
  - TypeScript 6.0 turns `strict` on by default, and `apps/api` passes it
    unchanged
  - typecheck, build and the unit tests passed: 49 in `apps/api`, 6 in
    `packages/shared`, 61 in `apps/web`. The four e2e suites, 35 tests,
    compiled through ts-jest but did not run, because the e2e runner resets the
    test database
  - `apps/api/dist` and `packages/shared/dist` held the same JavaScript as the
    TypeScript 5.9.3 build
  - `nest start --watch` with `@nestjs/cli` 11.0.21 compiled with no errors and
    served `GET /api/v1`
  - a catalog of the four lint packages passed `pnpm install`, a frozen
    reinstall and the images' filtered `--frozen-lockfile` install. In pnpm's
    default catalog mode, `pnpm add -D eslint` wrote `catalog:`, while
    `pnpm add -D eslint@9` and a hand-written `"eslint": "^9.0.0"` were
    accepted with warnings only. `catalogMode: strict` refused `eslint@9` but
    moved every newly added dependency into the catalog; `prefer` moved them
    too and accepted `eslint@9`
- ESLint 10 needs Node `^20.19.0 || ^22.13.0 || >=24`. CI takes the latest 22.x
  from `.nvmrc`, both images pin `node:22.23.2`, and `apps/web` already needs it
- ID-24 (`Ready`) also edits `apps/api/package.json` and the lockfile. The two
  items are independent; the one that lands second regenerates the lockfile

### Readiness Decisions

- Accepted by the owner on 2026-10-23:
  - every workspace package moves to ESLint 10 and TypeScript 6.0
  - every dev tool that two or more packages declare comes from one pnpm
    catalog: the eight listed under Scope
  - the catalog test guards it, with pnpm's default catalog mode
  - follow-up Issues #128 (TypeScript 7), #129 (NestJS 12) and #130
    (`test:debug`)
- Not chosen:
  - ESLint 10 alone, with TypeScript left split
  - cancelling ID-25: the lockfile churn is gone, but root, `apps/api` and
    `packages/shared` would stay on an end-of-life ESLint
  - moving `apps/web` back to ESLint 9 and TypeScript 5.9
  - aligning the specifiers by hand, or cataloging only the four lint packages
  - `catalogMode: strict`, first chosen and then dropped once the probe showed
    that it moves every newly added dependency into the catalog; moving every
    dependency into the catalog to suit it
  - TypeScript 7, which the toolchain cannot run (#128)
- Settled during readiness, open to review in this PR:
  - `apps/api` takes TypeScript 6.0's default `strict`
  - the three unused lint packages are removed
  - a `typescript` 5.9 under `@nestjs/cli` 11 stays; only `@nestjs/cli` 12
    drops it (#129)
  - the backlog Notes state the outcome; Title, Type and Level stay
- Implementation choices, settled in the implementation PR and its review: the
  exact 10.x and 6.0.x releases and the catalog ranges; the catalog test's file
  name, how it finds the workspace packages and reads `pnpm-workspace.yaml`,
  and its wording; where the `types` lists live; the documentation wording
- Documentation: as listed above, with the ADR added in this PR as
  "implementation pending". No `AGENTS.md` change: `catalog:` in each manifest
  points to the catalog, and the test names a violation. Feature pull requests
  do not edit `CHANGELOG.md`; Prepare release drafts it (`docs/07-process.md`)
- No architectural or product questions remain open for ID-25.

---

## ID-44 Revoke legacy GH CLI OAuth

Security cleanup from Issue #98. The goal is to invalidate the GitHub CLI token
that was exposed on the production VPS and that ID-42 removed locally without
invalidating. The owner decided on 2026-10-24 that only that one credential may
be affected; signing other environments out is not wanted. Whether that is
achievable turns on a fact only the owner can establish — whether the token's
value still exists anywhere — so the scope below branches, and what remains
undecided is named under _Open owner decision_. The owner performs every
action; an agent performs none. Repository-side this is documentation and a
record only: no app, API, shared-package, storage or production-tooling change,
and nothing reads or changes production.

### Step 1, owner-operated: is the token value available?

- [ ] The owner establishes whether the value of the VPS GitHub CLI token still
      exists in a place they control — a VPS backup or snapshot, the removed
      `~/.config/gh/hosts.yml`, or a password manager entry. Inspect any
      recovered credential privately: do not expose its value in terminal
      logs, shell history, reports or pull requests. Never write it to the
      repository or this file

### Step 2A, value available: revoke that credential alone

The agreed path, because it meets the owner's constraint exactly.

- [ ] The owner submits the value to the credential revocation API,
      `POST /credentials/revoke`, in a single unauthenticated request; an
      authenticated request is refused with `403`
- [ ] The GitHub CLI authorization itself stays in place. No environment is
      signed out, no re-login happens, and `COPILOT_GITHUB_TOKEN` is untouched,
      so the pre-check and replacement agreed for the account-wide path do not
      apply here
- [ ] Production is untouched: the VPS holds no GitHub credential (ID-42) and
      the release path reads public endpoints unauthenticated, so neither a
      tagged release nor any `make prod-*` command is affected

Evidence, required before `Done`. The first two are owner-supplied; an agent can
observe neither, and a criterion is checked only when the record cites it:

- [ ] The API's `202 Accepted` response, recorded without the credential value;
      acceptance alone does not prove that the target token was revoked
- [ ] The account's security log entry confirming revocation of the intended
      credential, with its timestamp and no token value disclosed
- [ ] `docs/production.md` section 9, step 7 no longer describes the global
      revocation as pending work and states that the exposed credential was
      revoked on its own; the "Tag-triggered releases" ADR keeps its historical
      record of the 2026-10-15 split
- [ ] The Definition of Done gate for a documentation-only change passes and CI
      is green on the record pull request

No repository check is needed on this path: no token the tooling uses changes.

### Step 2B, value gone

Out of scope until the owner decides; see _Open owner decision_. Nothing here
prescribes a path, and no criteria for one are written.

### Open owner decision

- If the value cannot be recovered, the only remaining lever is revoking the
  account-wide GitHub CLI authorization, which signs every environment out —
  the outcome the owner excluded on 2026-10-24. The choice is then between
  accepting that disruption at a moment of the owner's choosing and accepting
  the residual risk of a live token carrying `repo` and `workflow`. Readiness
  cannot settle this, which is why ID-44 is `Design` rather than `Ready`;
  rerun readiness once it is decided
- The criteria the owner approved on 2026-10-24 for the account-wide path — a
  re-login with gh's default scopes, the `COPILOT_GITHUB_TOKEN` check with
  replacement if needed, and the four evidence items — stay agreed for that
  path and are kept in _Readiness Decisions_ below. They are not restated as
  criteria, because that path is not the chosen one

### Baseline on `main`

Verified during readiness at `74fad19`:

- `gh auth logout --help` (gh 2.45.0) states that the authentication
  configuration is removed only locally and that the command does not
  invalidate authentication tokens. The VPS login that ID-42 removed with
  `gh auth logout` therefore still has a valid token, with the `repo` and
  `workflow` scopes that the "Tag-triggered releases" ADR describes as enough
  to push to every repository of the owner and to approve a pending production
  deployment
- Revoking only that token is mechanically possible but needs its value. Since
  2026-03-26 the credential revocation API (`POST /credentials/revoke`) accepts
  OAuth app access tokens (`gho_`), takes credential values in the body, must
  be called unauthenticated, and logs the revocation in the owner's security
  log. ID-42 removed the VPS login with `gh auth logout`, which deletes the
  local store, and its evidence records no token value, as it should not. The
  Authorized OAuth Apps page itself offers one revocation per app, with no
  per-device option
- `gh auth login` requests `repo`, `read:org` and `gist`; gh 2.45.0 calls these
  "the minimum set of scopes", which "cannot be removed". `workflow` is not part
  of it, and gh asks for it only to write workflow files, pointing at
  `gh auth refresh -s workflow`. Creating a workflow dispatch needs `repo`, not
  `workflow`, and the `workflow` scope grants "the ability to add and update
  GitHub Actions workflow files"
- This development environment is signed in as `avshukan` with a `gho_` token
  carrying `gist`, `read:org`, `repo` and `workflow`, stored in
  `~/.config/gh/hosts.yml`. Its `workflow` scope is above gh's minimum and was
  added by an explicit refresh; nothing in the repository's `gh` tooling needs
  it. `gh aw compile` changes `.lock.yml` workflow files, but pushing them here
  goes over SSH, which uses no token
- Repository tooling that needs `gh`: `make prune-merged`, the sweep dispatch in
  `scripts/backlog-sweep.mjs` and `AGENTS.md`, `gh issue list` in the
  `backlog-sweep` skill, `gh pr checks` in `.claude/settings.json`,
  `gh pr view` in the release instructions of `scripts/release.mjs`, and
  `gh aw compile` with `gh extension install` in `AGENTS.md`
- Git itself is unaffected in this environment: `origin` is an SSH remote, and
  the `gh auth git-credential` helper in the user's Git configuration applies
  to HTTPS remotes only
- The repository secret is `COPILOT_GITHUB_TOKEN`; Environment `production`
  holds `PRODUCTION_SSH_KEY`, an SSH key the revocation does not affect.
  Workflows otherwise use the Actions-provided `GITHUB_TOKEN`
- gh-aw v0.89.21, the version in the lock file header, requires
  `COPILOT_GITHUB_TOKEN` to be a fine-grained personal access token that can
  authenticate Copilot CLI, with `Copilot Requests` set to `Read` and the user
  account as resource owner, and states that the token must be a PAT rather
  than an OAuth user token. A fine-grained token is prefixed `github_pat_`, so
  a secret that meets the requirement cannot be a GitHub CLI token and the
  revocation cannot invalidate it
- In run `39941227375` the `Validate COPILOT_GITHUB_TOKEN secret` step passes
  and Copilot CLI then answers `429 Too Many Requests` on each of four
  attempts, which is a post-authentication response. The secret therefore
  authenticates. That run fails on the owner's exhausted Copilot request
  allowance, not on anything this item changes
- ID-42 is `Done`, and its Out of Scope, the "Tag-triggered releases" ADR and
  `docs/production.md` section 9 all name ID-44 as the deferred global
  revocation. No implementation dependency remains, but the revocation path
  still requires the owner to establish token availability or resolve the open
  decision

### Out of Scope (tracked separately)

- Reviewing the account's other authorized OAuth apps, personal access tokens
  and SSH keys — not planned here; a separate Issue through triage if wanted
- Replacing the GitHub CLI OAuth login with a fine-grained personal access
  token — not chosen below; it would change how `gh` is used in every
  repository of the owner, so it needs its own item if wanted
- Removing the VPS-local credential and proving that the VPS holds no GitHub
  credential → ID-42, already `Done` and recorded

### Readiness Decisions

- Accepted by the owner on 2026-10-24, after the independent review of the
  readiness pull request: only the credential exposed on the VPS may be
  affected. Other environments are not to be signed out, so the narrow
  revocation of Step 2A is the chosen path wherever it is possible, and the
  account-wide revocation is no longer the default route
- Accepted by the owner on 2026-10-24, before that review, and still the agreed
  shape of the account-wide path if it is ever chosen:
  - after the revocation the development environments are re-authorized with
    `gh auth login` and the GitHub CLI default scopes. Those are `repo`,
    `read:org` and `gist`, which gh calls the minimum set and refuses to
    narrow; `repo` is what the tooling needs, `workflow` is neither granted by
    default nor required by it
  - replacing `COPILOT_GITHUB_TOKEN` is in scope if it holds a GitHub CLI OAuth
    token, so the revocation cannot silently break issue triage
  - wider credential hygiene for the account stays out of scope, as an Issue
    through triage if wanted
  - this readiness pull request records the criteria; the owner then revokes,
    and a second documentation-only pull request records the evidence and moves
    ID-44 to `Done`, as ID-29 and ID-40 were recorded
  - all four items of the evidence set recorded in this pull request's history,
    the security log entry included
- Corrected by the independent review of 2026-10-24, with the facts recorded in
  _Baseline on `main`_:
  - the earlier criterion requiring the `workflow` scope was wrong twice:
    `gh auth login` does not grant it, and a workflow dispatch needs `repo`.
    No scope is added to satisfy a criterion
  - a `gho_` prefix marks an OAuth app token of any app, so the earlier
    prefix-based check of `COPILOT_GITHUB_TOKEN` was not sound. gh-aw's
    documented requirement, plus the observed post-authentication `429`,
    settles that the secret is not a GitHub CLI token
  - the earlier claim that a single token cannot be revoked was wrong. The
    credential revocation API accepts `gho_` values; what is missing is the
    value, not a mechanism. This is what made Step 2A possible
- Not chosen: a fine-grained personal access token in `GH_TOKEN` in place of the
  OAuth login (Out of Scope above), and a re-login with narrowed scopes
- Settled during readiness, open to review in this PR:
  - the backlog Notes name the owner-operated shape instead of repeating
    "security cleanup"
  - the level stays `Medium`. The still-valid token makes `High` arguable, but a
    level change belongs to a backlog sweep, not to readiness
  - the sweep dispatch is not exercised as a repository check
  - the item is `Design`, not `Ready`: Step 2A is fully settled, but whether it
    applies depends on Step 1, and Step 2B has no agreed path
- Documentation: none in this pull request. The record pull request updates
  `docs/production.md` section 9, step 7, which currently describes the
  revocation as pending, and leaves the ADR's dated record of the 2026-10-15
  split as history. Feature pull requests do not edit `CHANGELOG.md`; Prepare
  release drafts it (`docs/07-process.md`)
- Open: the question under _Open owner decision_. No other architectural or
  product question remains open for ID-44.

---

## Post-MVP (documented, not required now)

- Keyboard/a11y reorder for ballot
- Results caching
- Real-time result updates
- Percentage column in score table
- Server-side duplicate vote protection
