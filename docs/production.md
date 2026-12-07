# Production contract and operator runbook (ID-29)

**This runbook holds the production contract of ID-29 and its repository
implementation. The owner deployed it as verified release `v0.1.0` on
2026-09-19; the evidence is linked under
[Repository evidence and recorded runtime evidence](#repository-evidence-and-recorded-runtime-evidence).**
Host-changing commands
require owner operation from a reviewed, merged `main` SHA with successful
`checks` **and** `containers`; never deploy a PR branch. The owner completed
the #28 offsite backup and recovery drill for `v0.1.0` on 2026-09-19.

Ordinary releases after `v0.1.0` go through the tag-triggered workflow in
[section 9](#9-tagged-releases-id-42) (ID-42): the owner prepares, tags and
approves them, and the deployment and its verification run unattended. The
interactive commands in sections 1–8 remain the path for the first deployment,
host, firewall, Caddy, proxy-trust and other infrastructure changes, and
break-glass recovery.

## Fixed contract and prerequisites

| Item                          | Value                                                     |
| ----------------------------- | --------------------------------------------------------- |
| SSH / host / user             | `pet-projects-1` / `165.22.91.190` / `root`               |
| Checkout / Compose project    | `/opt/apps/rank-vote` / `rank-vote-prod`                  |
| Compose definition            | `docker-compose.prod.yml`                                 |
| Origin / API                  | `https://rankvote.avshukan.com` / same origin + `/api/v1` |
| Independent Caddy project     | `/opt/infrastructure/caddy`                               |
| Configuration                 | `/etc/rank-vote/prod.env`                                 |
| PostgreSQL 17 database / role | `rank_vote_prod` / `rank_vote_app`                        |
| External data volume          | `rank_vote_prod_postgres_data`                            |
| Verified release state        | `deploy-state/current.env`, `deploy-state/previous.env`   |

Every deployment, manual or tag-triggered, keeps this contract:

- **One origin.** The web image embeds the non-secret build input
  `VITE_API_URL=https://rankvote.avshukan.com/api/v1`, checked in the served
  bundle, so changing it needs a new web image. The API's `CORS_ORIGIN` is
  exactly the origin, with no development origin or wildcard. DNS points
  directly at the VPS (section 1)
- **One trusted hop.** The API gets `TRUSTED_PROXY_HOPS=1` only once
  inspection shows that all browser traffic crosses exactly one hop, Caddy,
  and that no direct route reaches the API, through the public or the host's
  loopback interfaces (sections 1, 3 and 5). The rule covers requests from
  outside the API container; its own healthcheck calls it over the container's
  loopback
- **One API.** Exactly one API container and one Node process; more replicas
  wait for shared rate-limit state (ID-34)
- **Fail-closed configuration.** A missing value, or one still equal to a
  repository development credential or origin, stops the deployment before
  any running service changes; there is no `${VAR:-default}` fallback. Each
  service receives only its own settings from `prod.env`, never the whole file
- **Secrets** never enter Git, image layers or metadata, release manifests,
  command-line arguments, CI output or logs
- **Release identity.** Images are built on the VPS from the clean checkout at
  the full SHA and tagged `rank-vote-api:<full-sha>` and
  `rank-vote-web:<full-sha>`, never `latest` or the local `:local` tags; there
  is no image registry. The build and its checks finish before web and API stop
- **Storage.** No deploy or rollback command runs Compose with `--volumes` or
  otherwise deletes `rank_vote_prod_postgres_data`; a missing volume is a
  refusal, never an empty replacement (section 2). The volume is storage, not
  a backup
- **Caddy** stays a separately managed project; Ranking Vote never stops or
  recreates it (section 3)

Ubuntu needs Python 3.9+, Git, Make, `tar`, Docker Engine 24+, Compose 2.20+,
`ip`, `ss`, `iptables` and `ip6tables`. The production tooling needs no GitHub
credential: `check_source` reads the public repository's CI runs, their jobs
and the `main` rules through the GitHub REST API without authentication, and
the checkout fetches over HTTPS. The old GitHub CLI login on the VPS is removed
right after the first tagged release (section 9, step 7 of the setup). Node/pnpm run inside build images; no host Node
installation is needed. Sequential builds require at least 5 GiB free Docker
disk and 1 GiB available RAM plus swap; inspect actual headroom for the shared
VPS before proceeding. These are refusal thresholds, not resource reservations.

Production commands use the host-local Docker daemon, verify the Ubuntu host's
IPv4 and fixed checkout, and reject remote Docker contexts. The local
`docker-compose.yml`, `make db-up`, `make stack-up` and `make container-smoke`
retain their development behavior.

### Recorded implementation-phase checks

- Base `main`: `cc65f4c0ed269bdee4f6e50a86fc604b228012ea`; #35 is merged
  (PR #50).
- On 2026-09-16, the owner authorized adding `containers` to the active
  `protect-main` ruleset. Both `checks` and `containers` are now required;
  the remaining ruleset settings were preserved. Deployment tooling also
  requires both jobs to succeed on the exact release SHA.
- SSH alias `pet-projects-1` did not resolve in the implementation environment;
  no VPS inspection or mutation took place. The following host audit is
  mandatory before provisioning. No VPS resource/version/DNS result is implied
  by the local smoke tests.

## 1. Read-only audit and exact release checkout

From the owner's machine, verify the existing SSH alias resolves to root on
the intended host. Preserve a private audit outside git:

```bash
ssh -G pet-projects-1
ssh pet-projects-1 'hostname; id; cat /etc/os-release; ip -brief address; docker version; docker compose version; df -h; free -m; docker ps --format "{{.Names}} {{.Ports}}"; docker network ls; ss -lntup; iptables -S; iptables -t nat -S; ip6tables -S; ip6tables -t nat -S'
```

Review the DigitalOcean firewall separately; host firewall output cannot prove
cloud rules. Inventory all existing Caddy sites and record each URL and its
expected response, including any authenticated sites. Inspect Caddy version,
Compose labels, config-file mounts and network membership **without dumping
container environments or secret-bearing Caddy config into shared logs**.
Confirm existing public services, IPv4 and IPv6 addresses, and DNS A/AAAA
records. The A record must resolve directly to `165.22.91.190`; every AAAA
record must identify this host and have the same exposure policy. If IPv6 is
unconfigured, record that fact and ensure there is no stale AAAA record. A CDN
or additional proxy requires a separate trust decision.

After merge, select the full SHA from the successful **push-to-main** CI run
(a PR's synthetic merge SHA is not sufficient). Prepare the fixed checkout:

```bash
cd /opt/apps/rank-vote
git fetch origin main
git switch --detach <full-CI-green-main-sha>
git status --short
```

Provision the checkout initially with `git clone` if absent. Keep repository
contents owned by root. Do not stash or discard unexplained production changes.
The CLI verifies origin, a detached clean HEAD, exact full SHA, ancestry on
fresh `origin/main`, the latest matching CI run and both successful jobs.

## 2. First provisioning: configuration, network, volume

These commands are **first-deployment-only**, after the audit above:

```bash
make prod-config
make prod-preflight BEFORE_PROVISION=1
make prod-provision RELEASE_SHA=<full-CI-green-main-sha>
```

`prod-config` checks source/host before generating two independent 256-bit
random hex passwords directly into the configuration file. It never prints
them and refuses to replace an existing file. `/etc/rank-vote` must be
`root:root 0700`; `prod.env` must be a regular `root:root 0600` file. Both are
outside git and every build context. `deploy/prod.env.example` is a reference
with deliberately invalid placeholders, not a working default.

The file holds exactly the six keys that `validate_config` requires:
`DATABASE_URL`; `PORT=3000`, which the Caddy upstream `rank-vote-api:3000`
expects (section 4); `CORS_ORIGIN=https://rankvote.avshukan.com`;
`TRUSTED_PROXY_HOPS=1`; and the two passwords `POSTGRES_BOOTSTRAP_PASSWORD`
and `POSTGRES_APP_PASSWORD`.

The literal env format is `KEY=value` without quoting, interpolation, whitespace
or shell commands. Values are never sourced by a shell. If credentials are
changed manually, `DATABASE_URL` must contain the exactly percent-encoded
application password. Do not put credentials in terminal arguments/history.
Changing this file does **not** rotate credentials in an existing database;
credential rotation requires a separately reviewed database operation.

`prod-provision` requires typing the exact volume name, refuses when release
state or that volume already exists, and explicitly creates
`rank_vote_prod_postgres_data`. It creates the dedicated external
`rank-vote-api-proxy` network if absent and requires it to be empty at this
point. It never creates the shared `web` network. If interrupted after resource
creation, inspect the resources and continue the runbook; do not delete/recreate
storage to make provisioning pass. Ordinary deploy/rollback only inspect the
external volume and fail if it is missing. Compose cannot silently substitute
an empty project-derived volume.

### PostgreSQL initialization

The official PostgreSQL 17 entrypoint runs
`docker/postgres/init-production.sql` only for empty PGDATA. The admin identity
`rank_vote_bootstrap` initializes the cluster; SQL reads the app password with
psql `\getenv`, creates `rank_vote_app` with `NOSUPERUSER NOCREATEDB
NOCREATEROLE NOREPLICATION`, and gives it database/public-schema ownership.
API/migrate receive only the app `DATABASE_URL`, never the bootstrap credential.
Only PostgreSQL receives the two bootstrap inputs. There is no test database,
development init script, schema reset or runtime migration in the API entrypoint.

An interrupted bootstrap can leave nonempty but incomplete PGDATA. In that
case PostgreSQL may restart but migrate fails; preserve storage and diagnose the
initialization error. Never reset a volume or retry bootstrap automatically.

## 3. Attach independently managed Caddy

Web joins external `web` as `rank-vote-web`; API joins external
`rank-vote-api-proxy` as `rank-vote-api` and **does not join `web`**. Only Caddy
and the single API may be on the dedicated proxy network. PostgreSQL/migrate/API
share internal `rank-vote-prod-db`. All four application services have no host
ports or host networking.

The owner applies `deploy/caddy-network.override.yml` as an additional Compose
file for the existing Caddy project. Copy it to
`/opt/infrastructure/caddy/rank-vote-network.override.yml`, merge it with the
**existing ordered list of Compose files** found in Caddy's
`com.docker.compose.project.config_files` label, and run `docker compose ...
config --quiet`. Preserve every existing network and configuration file. Record
the full invocation in that project's operator instructions so any future
Caddy recreation also uses the overlay. This project cannot prescribe the
uninspected external project's base filenames.

Attach the already-running Caddy container without stopping or recreating it:

```bash
docker network connect rank-vote-api-proxy <inspected-existing-caddy-container>
```

Do this only once; if already attached, inspect membership instead. Docker
retains attachment across restart; the saved Compose overlay preserves it across
future recreation by Caddy's owner. Ranking Vote deploy/rollback never runs
`compose up`, stop or recreate against the Caddy project.

## 4. Deploy the release

```bash
make prod-preflight
make prod-deploy RELEASE_SHA=<full-CI-green-main-sha>
```

The host-local kernel lock rejects concurrent deploy/provision/rollback and is
automatically released when the process exits, including failure. The lock file
contains no secrets and is never deleted to bypass a running deployment.

Deployment performs these steps:

1. Validate source, both CI jobs, host, networks, external volume and root-only
   config. Render and validate the production model without printing secrets.
   Review the printed network/firewall audit and confirm the host boundary.
2. Build API then web from `git archive` of the exact commit. This excludes
   ignored/untracked files from the build context. Existing full-SHA tags are
   reused and revision-checked, never overwritten. Web receives the explicit
   nonsecret production `VITE_API_URL`. Verify its bundle contains that URL and
   no development API URL. Verify the Prisma CLI runs without network access;
   its schema engine is downloaded during image build.
3. Save the last verified current release as previous, then stop web/API with
   API's explicit 30-second grace period. Leave existing PostgreSQL running;
   start/bootstrap it only if needed on first deployment.
4. Recreate/run migrate **once**, with the exact API image and `prisma migrate
deploy`. Preserve redacted diagnostics in root-only `deploy-state`.
5. On success start one API, wait for health, then start web. Verify health,
   immutable image IDs, migration completion, network membership and one Node
   process. `unless-stopped` governs PostgreSQL/API/web; migrate uses `no`.
6. Pause for first Caddy routing and the external proxy checks below. Restart
   the one API after the probe to clear its test buckets. Perform HTTPS health,
   frontend/bundle, create/fetch/full-ballot/Borda and direct SPA-route smoke.
   Record the smoke poll ID immediately, even if a later step fails.
7. Pause for external browser, existing-site and controlled persistence checks.
   Fetch the recorded poll/results again, verify internal state, then atomically
   write the new `current.env`.

A build failure leaves the running application untouched. A migration failure
leaves web/API stopped and PostgreSQL running, retains the failed migrate
container plus redacted log, and exits. It never retries, resolves migrations,
resets data or starts old code against uncertain schema. Later verification
failure does not promote the candidate: `current.env` remains the last verified
release, which may differ from the running candidate. Inspect before retrying.

### First Caddy routing, while deploy waits

From a second SSH session in the same clean release checkout:

```bash
make prod-caddy
```

The reviewed snippet in `deploy/Caddyfile.rank-vote` routes both exact `/api/v1`
and `/api/v1/*` to `rank-vote-api:3000`, everything else to
`rank-vote-web:80`. Caddy retains TLS/certificate ownership. Its upstream header
rules explicitly replace forwarding identities with the socket peer address and
remove `Forwarded`; there is no CDN or second trusted hop.

`prod-caddy` supports a regular `/opt/infrastructure/caddy/Caddyfile`, mounted
as `/etc/caddy/Caddyfile` or through `/etc/caddy`. It appends the reviewed site
to the entire existing file, refuses duplicate domain/backup, validates both old
and candidate configurations inside the existing Caddy container, saves
`Caddyfile.before-rank-vote`, and performs a graceful reload from stdin. Only
then does it persist the candidate, keeping the inode for single-file bind
mounts. Failure reloads/preserves the previous valid config. Command output that
could contain unrelated Caddy secrets is withheld. Other layouts must be
recorded during read-only preflight and get a reviewed adjustment before apply;
do not guess at imported files or replace the existing configuration.

After reload verify **every** inventoried existing site, using its expected
response, before confirming public verification. If the first release fails,
restore the saved Caddyfile using the inspected Caddy container ID:

```bash
docker exec -i --workdir /etc/caddy <caddy-container> caddy validate --config - --adapter caddyfile < /opt/infrastructure/caddy/Caddyfile.before-rank-vote
docker exec -i --workdir /etc/caddy <caddy-container> caddy reload --config - --adapter caddyfile < /opt/infrastructure/caddy/Caddyfile.before-rank-vote
# Only after successful validation/reload; preserve the bind-mounted inode.
cat /opt/infrastructure/caddy/Caddyfile.before-rank-vote > /opt/infrastructure/caddy/Caddyfile
```

Retain PostgreSQL and its volume. Do not publish a release tag.

## 5. External proxy and client-IP proof

Reserve a quiet maintenance window and a dedicated external test IP. Do not
use an office/NAT address carrying production users. On first deployment all
buckets are fresh; on redeploy a new API process is fresh too. Run:

```bash
python3 -m scripts.production.probe ports <each-public-IPv6-address-if-any>
python3 -m scripts.production.probe proxy
```

The port probe checks the fixed IPv4 plus supplied IPv6 addresses on `3000`
and `5432`. Run it from outside the VPS, and test loopback exposure separately
on the VPS (`127.0.0.1` and `::1`). Confirm only intended host services such as
SSH and Caddy's 80/443 are published. There must be no public route directly to
a container subnet or Docker daemon.

The proxy probe sends seven deliberately invalid create-poll requests, varying
forged `X-Forwarded-For`, `X-Real-IP` and `Forwarded`. The first five must return
400, then 429 with `Retry-After`; no poll is created. **Before resetting API**,
run from a second machine/network with a different public egress IP:

```bash
python3 -m scripts.production.probe peer-check
```

This must return 400. Combined with the inspected Caddy socket-peer header rule
and network boundary, distinct buckets prove Caddy is not collapsing all users
onto its own address, and changing forged headers cannot choose a bucket. A
one-client test alone cannot prove the actual client identity.

Once these pass, type `PROXY VERIFIED <sha>` into the waiting deployment. It
restarts the single API to clear the probe buckets **before** user-flow smoke.
Do not run the proxy probe again after that reset. For standalone later flow
checks use `python3 -m scripts.production.probe flow`; it consumes one create
request and one ballot and prints the poll ID. Every HTTP smoke uses standard
TLS CA/hostname verification, with no insecure bypass.

## 6. Controlled persistence and recovery check

While deploy waits at `PUBLIC VERIFIED`, use the same candidate SHA in a second
SSH session. Define a convenience command that reads the production env file
without sourcing or printing it:

```bash
export RELEASE_SHA=<candidate-full-sha>
prod_compose() {
  docker compose --project-name rank-vote-prod \
    --env-file /etc/rank-vote/prod.env \
    --file /opt/apps/rank-vote/docker-compose.prod.yml "$@"
}
prod_compose stop web api
prod_compose up --detach --no-deps --force-recreate --wait --wait-timeout 180 postgres
prod_compose up --detach --no-deps --force-recreate --wait --wait-timeout 180 api
prod_compose up --detach --no-deps --force-recreate --wait --wait-timeout 180 web
python3 -m scripts.production.probe persist <recorded-smoke-poll-id>
prod_compose ps --all
```

This deliberately exercises recreation of all long-running services with the
same external data volume. No migration is rerun. Confirm migration remains
exited 0 and all long-running services are healthy. Inspect recent private logs
for restart loops/errors without copying credentials into reports.

To prove automatic recovery when PostgreSQL starts later, in the same controlled
window stop PostgreSQL, recreate API with `--no-deps`, bring PostgreSQL back with
`up --detach --no-deps --wait postgres`, then wait for API health and rerun the
read-only `persist` probe. If the Node process fails startup, `unless-stopped`
retries it; the PostgreSQL driver reconnects when the database returns. Local
`prod-smoke` exercises this actual sequence. No readiness endpoint, monitoring
system or custom retry supervisor is added. Do not force a shared-host reboot
for #29; confirm at the next planned reboot.

Open the public frontend and `/poll/<id>/results` in an external browser.
Confirm the 2/1/0 Borda result, valid HTTPS, no mixed content/console errors,
and the existing sites. Then confirm `PUBLIC VERIFIED <sha>`; deploy rechecks
persisted data and internal state before promoting the manifest.

## 7. Release identity and rollback

`deploy-state` is `root:root 0700`, manifests are `0600`. Each contains full SHA,
API/web full-SHA tags, immutable image IDs, production URL, UTC deployment time,
release tag (initially empty), and smoke poll ID. No database URL or credential
is stored. File updates use write/fsync plus same-filesystem atomic rename.
`previous.env` is prepared before downtime so a failed redeploy can restore the
last verified application too; a failed first deployment has no previous release.
Do not prune either saved image. Tags are checked against stored IDs before
rollback; missing or retagged images cause refusal, never a rebuild.

```bash
make prod-rollback
```

Run from the current clean CI-green tooling checkout. The operator must type
`COMPATIBLE <previous-sha>` only after reviewing **all already-applied migrations**
against the previous code. Rollback reads `previous.env`, stops/recreates only
web/API, repeats health and public verification, then records that application
as current. It runs the current tooling's public smoke against the previous
release's images, so that smoke must also pass on older releases: it asserts
nothing about `GET /api/v1`, which `v0.2.0` still answers with the scaffold
that ID-30 removed. Rollback never builds images, runs migrations, operates
PostgreSQL or rolls data back. If compatibility is uncertain, continue downtime
and use a reviewed forward fix or a separately chosen restore procedure. A
first failed deployment cannot be rolled back to a nonexistent previous
application.

## 8. Tag and immediate recovery handoff — manual path, after verified deployment only

This is how `v0.1.0` was tagged, and it stays the path after a manual
deployment. A tag-triggered release (section 9) creates its tag first and
records it in `current.env` when it promotes the release.

After owner acceptance of the smoke-verified `current.env`, create/push the
annotated tag on **its recorded SHA**, then attach that tag to the same manifest:

```bash
git tag -a v0.1.0 <deployed-full-sha> -m 'First verified production release'
git push origin v0.1.0
python3 -m scripts.production.cli tag --tag v0.1.0
```

This updates tag metadata without changing recorded image IDs/SHA. Then request
a backlog sweep, naming the verified release by its tag and full deployed SHA
(releases after v0.1.0, which predates the sweep workflow). Run it from the
owner's workstation, where `gh` is authenticated as the owner with permission
to run GitHub Actions workflows — not from the VPS, where production needs no
GitHub credential and none remains after the transition in section 9:

```bash
gh workflow run backlog-sweep.yml -f reason="release <tag> at <deployed-full-sha>"
```

This step belongs here, after the deployment and its production verification
succeeded; pushing the tag never requests a sweep by itself. For v0.1.0 the
owner then completed #28: an offsite logical dump was copied outside
VPS/DigitalOcean, restored into clean PostgreSQL 17 and verified through the
recorded smoke poll. The volume is storage, **not backup**. #28 did not wait for
the post-deployment record, which ID-40 made later: it dated the changelog and
recorded the runtime evidence for `v0.1.0`.

## 9. Tagged releases (ID-42)

Merging to `main` never deploys. A release is the owner's decision, expressed
in the reviewed changelog, the tag and the one `production` approval;
everything after that approval is automated. The logic lives in
`scripts/release.mjs` (workflows) and `scripts/production/unattended.py` (VPS).

### Flow

1. **Prepare.** Actions → **Prepare release** → **Run workflow** with the
   version, `vMAJOR.MINOR.PATCH` following the SemVer policy in
   `docs/07-process.md`. It opens one ordinary pull request from
   `chore/release-<version>` that adds the dated `CHANGELOG.md` entry, with a
   summary drafted from the subjects of the first-parent commits since the
   highest release tag. The entry records the exact `main` commit it was
   drafted from in an HTML comment. It never creates a tag or touches
   production. A second run for the same version refuses and links the open
   pull request.
2. **Review and merge.** Approve the pull request's workflow runs (the workflow
   token opened it), edit the entry, and merge it **while `main` is still at
   the prepared commit**, changing nothing but `CHANGELOG.md`. If anything else
   merged first, close the pull request and run **Prepare release** again: the
   merge commit would otherwise carry changes the entry does not describe.
3. **Tag exactly its merge commit**, once that commit's `main` push CI run has
   passed `checks` and `containers`. The pull request description gives the
   commands; their `test` refuses to tag a merge commit whose parent is not the
   prepared commit. Push one release tag at a time: GitHub creates no event
   when more than three tags are pushed at once. Never tag a later commit;
   changes merged after the preparation need a new **Prepare release**.
4. **Validation**, in the **Release** workflow, without any secret or VPS
   access: the version pattern; an annotated tag on the event's commit; that
   this commit is the merge commit of the merged `chore/release-<version>` pull
   request and reachable from `main`; that its latest `ci.yml` push run on
   `main` succeeded, with `checks` and `containers` successful on that exact
   SHA; that the tag is the highest release tag; that the top `CHANGELOG.md`
   entry at that commit is the tag's, dated and non-empty; that the entry's
   recorded `main` commit is the merge commit's first parent, with only
   `CHANGELOG.md` changed between them; and that the `production` Environment
   exists with the protection below. A workflow that
   references a missing Environment makes GitHub create it without protection,
   so a tag pushed before the owner's setup stops here. CI is never re-run
   here. A failed validation requests no approval.
5. **Approve** the waiting `deploy` job of the `production` Environment: the
   only human step before production changes.
6. **Deploy and verify** on the VPS, unattended (below).
7. **Sweep.** After a verified release, a separate job dispatches
   `backlog-sweep.yml` on `main` with the reason `release <tag> at <full-sha>`.

### On the VPS

The `deploy` job connects as `root@165.22.91.190` with the deploy key, against
the pinned host key. The key's forced command is
`/usr/local/sbin/rank-vote-release`, installed from `deploy/rank-vote-release`.
The wrapper accepts only `<tag> <full-sha>`. Holding the deployment lock, it
fetches `main` and the tag over HTTPS with no credential helper and no hooks,
verifies that the tag is annotated and points to the SHA, that the SHA is on
`main` and that the checkout is clean, and only then detaches the checkout at
the SHA. It starts `python3 -m scripts.production.cli release` in its own
session and hands it the locked descriptor, so a lost SSH connection or a
cancelled workflow run does not interrupt the release; this relies on logind's
Ubuntu default of not killing root's processes when a session ends. The
release's status goes to `deploy-state/release-<tag>-<time>.status` and
streams to the Actions log.

The `release` action repeats `check_source`, the configuration, Compose model
and tag checks, then compares the candidate with `current.env`:

| Candidate                                                   | Result                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| Same tag and SHA as `current.env`                           | Already current: nothing is built, stopped, prepared, migrated or written |
| Same SHA under another tag, or none                         | Refused: one SHA never gets a second release tag                          |
| `current.env`'s SHA is not an ancestor of the candidate SHA | Refused: a downgrade or divergent history                                 |
| Version not greater than `current.env`'s tag                | Refused                                                                   |
| Otherwise                                                   | Deployed                                                                  |

A deployment runs `preflight` and the same `release.deploy` sequence as
`make prod-deploy`: images built and checked before downtime, `previous.env`
prepared, web/API stopped, one migration, API then web healthy, and
`internal_verify`. Public verification is `smoke` through the production origin
with TLS verification, then a read of the previous release's `SMOKE_POLL_ID`,
which must still show its title, options and at least one ballot. Its exact
count is not checked, because that poll ID is public. After `internal_verify`
again, `current.env` is promoted with `RELEASE_TAG` in one atomic write, the
release's only success boundary.

None of `HOST VERIFIED`, `PROXY VERIFIED` or `PUBLIC VERIFIED` is asked, and
the first-deployment operator checks do not run: firewall, cloud-firewall and
IPv6 review, proxy and second-peer probes, external port probes, the other
Caddy sites, the browser check, the recreation drill and the reboot. An
application release cannot change what they inspect, and `make prod-smoke`
proves the release code against the reviewed Caddy route in CI. Host,
firewall, Caddy, proxy-trust and infrastructure changes use the interactive
`make prod-deploy` with sections 4–6.

The Actions log is public, so the release prints only curated status lines.
The host audit, raw tool output and a failure's redacted traceback go to the
root-only `deploy-state/release-<tag>-<time>.log`.

### Failures and reruns

| Failure                                                        | State                                                                           | Next step                                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Validation, rejected approval, or none within GitHub's 30 days | Nothing changed                                                                 | Fix and re-run the run, or prepare a new version                                            |
| The release-prep pull request merged after `main` moved        | Nothing changed                                                                 | Run Prepare release again for a greater version; its entry also covers what was missed      |
| SSH or host key                                                | Nothing changed                                                                 | Check the Environment settings, then re-run                                                 |
| A refusal by the wrapper or the VPS before any change          | Nothing changed                                                                 | As the status line says                                                                     |
| The deployment lock is held                                    | Nothing changed by this run                                                     | Re-run once the other operation has finished                                                |
| Build or image check                                           | The running release is untouched                                                | Fix, then re-run the same tag                                                               |
| Migration                                                      | Web/API stopped, PostgreSQL running, redacted log in `deploy-state`             | Diagnose first; a forward fix as a new patch release, or `make prod-rollback` if compatible |
| Health or public verification                                  | `current.env` names the last verified release; the candidate may run unverified | `make prod-rollback` or a forward fix; re-run the same tag only for a transient cause       |
| Runner disconnect or cancelled run                             | The VPS release finishes under its lock                                         | Re-run later: already current, refused while locked, or retried                             |
| Sweep request                                                  | The release is verified                                                         | Re-run the failed jobs (only the request), or `gh workflow run` with the same reason        |

Nothing is rolled back automatically. A re-run of the deploy job needs a new
approval and never moves a tag. Once a release is verified, re-running the run
is a no-op that continues to the sweep, and `backlog-sweep.yml` records a
repeated reason once. A release tag is never moved, deleted or recreated; a
code fix is a new commit with a new patch release.

### One-time owner setup

Owner-operated after the ID-42 implementation merges. The first release made
this way, `v0.2.0` (the one carrying ID-19), was prepared, tagged, approved
once and verified unattended on 2026-10-13, with `previous.env` keeping the
`v0.1.0` manifest; the VPS GitHub login was removed right after it. The record
is _Completion evidence_ in the
[ID-42 criteria at `1914f28`](https://github.com/avshukan/rank-vote/blob/1914f28cd76bfe6fa5d291fa689bb8a8d4143d70/docs/acceptance-criteria.md#id-42-automate-tagged-releases).

1. **Deploy key.** On the workstation, generate a dedicated key:
   `ssh-keygen -t ed25519 -N '' -C rank-vote-release -f rank-vote-release`. The
   private key goes only into the Environment secret; delete the local copy
   afterwards.
2. **Wrapper.** On the VPS, install the reviewed file from the merged commit
   without changing the checkout, and reinstall it whenever
   `deploy/rank-vote-release` changes:

   ```bash
   cd /opt/apps/rank-vote && git fetch origin main
   git show <merged-full-sha>:deploy/rank-vote-release > /root/rank-vote-release.new
   install -o root -g root -m 0755 /root/rank-vote-release.new /usr/local/sbin/rank-vote-release
   rm /root/rank-vote-release.new
   ```

3. **Forced command.** Append the public key to `/root/.ssh/authorized_keys`:

   ```text
   restrict,command="/usr/local/sbin/rank-vote-release" ssh-ed25519 AAAA... rank-vote-release
   ```

   Then confirm that it gives no shell: `ssh -i rank-vote-release root@165.22.91.190`
   and the same with `id` appended must both print `rank-vote-release: refused`
   and exit 64.

4. **Pinned host key.** Take the line from `ssh-keyscan -t ed25519 165.22.91.190`
   and check its fingerprint against `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`
   on the VPS; a scan alone trusts whatever answered.
5. **Environment `production`** (Settings → Environments): the owner as required
   reviewer; **Prevent self-review** off, because the owner both tags and
   approves; **Allow administrators to bypass** off; deployment branches and
   tags limited to the tag rule `v*`; secret `PRODUCTION_SSH_KEY` (the private
   key) and variable `PRODUCTION_SSH_KNOWN_HOSTS` (the verified host-key line).
   The Environment holds only these two. No production application or
   database secret is stored in GitHub; they stay in `/etc/rank-vote/prod.env`
   on the VPS.
6. **Tag ruleset** (Settings → Rules → Rulesets → New tag ruleset): target
   `v*`, enforcement active, **Restrict updates** and **Restrict deletions**,
   no bypass.
7. **Remove the VPS GitHub credential immediately after the first successful
   tagged release.** This is a transition: the first tagged release may still
   run while the old GitHub CLI login is on the VPS, although the release path
   never uses it, and its evidence records that it was present. Then run
   `gh auth logout -h github.com` on the VPS and remove any `gh`-based
   `credential.helper` from root's Git configuration. Confirm on the VPS that
   `gh auth status` reports no login, that
   `git config --global --get-all credential.helper` names no `gh`, and that
   `GH_TOKEN` and `GITHUB_TOKEN` are unset. Every later tagged release runs
   with no GitHub credential on the VPS. Revoking the global **GitHub CLI**
   OAuth authorization under GitHub → Settings → Applications is separate
   security cleanup (ID-44), because it also signs the owner's development
   environments out; it does not block ID-42 or a tagged release.

## Repository evidence and recorded runtime evidence

Repository tests cover config/model rejection, exact source/CI checks, missing
volume, locking, manifest transitions, migration failure and rollback refusals.
`make prod-check` renders real Compose with disposable dummy credentials.
`make prod-smoke` uses randomly named local resources, real PostgreSQL bootstrap,
offline migrations, production-URL images, Caddy routes/header probes, a full
vote and recreation/recovery. It never depends on production resources.
`make container-smoke` continues to verify the separate local development stack.
For tagged releases, `scripts/release.test.mjs` covers Prepare release, the
validation before approval, the deploy job's SSH contract and the sweep request.
The Python tests cover the unauthenticated GitHub reads, the ordering rules, the
lock handover, the unattended release with its curated output and failure
states, and the wrapper. `make prod-smoke` also runs the automated public
verification against its local stack.

The repository tests alone do not establish actual VPS identity/resources,
firewall/DNS/IPv6, installed Caddy layout and existing sites, production
secrets/storage, exact merged-SHA build, external HTTPS/browser/client-IP proof,
production persistence, manifests or tag. The runtime evidence for `v0.1.0` is
_Completion evidence_ in the
[ID-29 criteria at `1914f28`](https://github.com/avshukan/rank-vote/blob/1914f28cd76bfe6fa5d291fa689bb8a8d4143d70/docs/acceptance-criteria.md#29-first-production-deploy). Its subsection
_Criteria without recorded runtime evidence_ names the checks that have no
recorded result; `docs/08-known-limitations.md` (Operations) summarizes them.
The owner-supplied evidence of the ID-28 recovery drill is _Completion evidence_
in the [ID-28 criteria at `1914f28`](https://github.com/avshukan/rank-vote/blob/1914f28cd76bfe6fa5d291fa689bb8a8d4143d70/docs/acceptance-criteria.md#28-manual-offsite-backup), summarized
in `docs/10-storage.md` (Stage 1).

Reference semantics: [Docker Compose services](https://docs.docker.com/reference/compose-file/services/),
[Caddy CLI validation/reload](https://caddyserver.com/docs/command-line),
[Caddy upstream headers](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy),
[PostgreSQL 17 psql variables](https://www.postgresql.org/docs/17/app-psql.html).
