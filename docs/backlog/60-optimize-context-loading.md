# ID-60 Optimize context loading

Temporary readiness context, from Issue #156. `State = Blocked`: ID-60 waits
for ID-59 (Trim acceptance criteria). Readiness ran on 2026-12-02 against
`main` at `536b602`. This file keeps what that pass measured and what the
owner decided, so the recheck does not repeat it. Once ID-59 is in `Done`,
rerun `task-readiness`; the criteria then go to `docs/acceptance-criteria.md`,
and this file is deleted when ID-60 is done.

## Blocker

Issue #156 places this work after #155, which became ID-59. ID-59 is `Ready`
and not implemented. ID-60 depends on it in two ways:

- ID-59 removes about 163,000 characters from `docs/acceptance-criteria.md`,
  the largest document agents read. The "before" baseline of ID-60 must be
  taken after that, or ID-59's saving would be counted as ID-60's.
- ID-59 edits `task-readiness`, `backlog-sweep`, `docs/07-process.md` and the
  header of the criteria file. ID-60 reviews the same texts for reading
  instructions, so criteria written now would cite text that is about to
  change.

Unblocked when both ID-59 PRs are merged and ID-59 is in `Done`.

## Confirmed facts

Sizes are characters (`wc -m`) on `main` at `536b602`.

- **Always loaded:** only `AGENTS.md`, 13,755 characters, about 3,500 tokens
  (estimated, not measured). Claude Code imports it through the `CLAUDE.md`
  shim; Codex and Copilot read it natively (`docs/06-decisions.md`, _Single
  canonical AGENTS.md_). On the owner's machine, five Claude Code sessions of
  2–6 requests peaked at 46,300–47,400 input tokens, so `AGENTS.md` is roughly
  7–8% of the context a session starts with. The rest belongs to the tool, not
  to this repository.
- **Key Documentation:** `AGENTS.md` introduces its list of 13 files with
  "Read these files to understand the project before making changes". The
  files total 367,536 characters, and `docs/acceptance-criteria.md` is 248,421
  of them. After ID-59 the list is about 204,000 characters (estimate).
- **That sentence is the only broad reading instruction.** `task-readiness`
  asks for "only applicable documents". `backlog-sweep` reads
  `docs/backlog.md` and the criteria of the items it reviews, which a sweep
  needs. `.github/workflows/issue-triage.md` reads the backlog and the open
  Issues, and four larger documents "only when relevant". `verify-app`,
  `handoff`, `retro`, the `README.md` prompts and the PR template name no
  documents to read.
- **Token usage is recorded locally** by both CLIs, per request: Claude Code
  in `~/.claude/projects/<project>/*.jsonl` (`message.usage`), Codex in
  `~/.codex/sessions/**/rollout-*.jsonl` (`token_count` events). Both formats
  were parsed in this pass. A headless run of either CLI was not tried.

Observed reading, from the local session logs. A document counts as touched
when a command names it, and the character counts are command output, so they
are approximate.

| Agent                | Sessions               | What they read                                                                                                                                                                         |
| -------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code          | 16, 5 Nov – 2 Dec 2026 | None read the whole list. At most 9 of the 13 files were touched, mostly through `grep`.                                                                                               |
| Codex                | 11, 2–15 Sep 2026      | 9–13 of the 13 files touched. The cause is unknown: the prompts were attachments that the logs do not contain.                                                                         |
| Codex                | 11, 5 Oct – 5 Nov 2026 | 2–6 files touched, yet 63,000–193,000 characters of output per session: up to 99,000 from `docs/acceptance-criteria.md` and up to 45,000 from `docs/backlog.md`, three times its size. |
| Copilot coding agent | —                      | Not measured: its sessions run on GitHub.                                                                                                                                              |

## Accepted decisions

Owner, 2026-12-02:

- **Outcome:** `Blocked` by ID-59 with a recheck after it, not `Ready` with an
  ordering note.
- **Routing only.** ID-60 replaces the _Key Documentation_ section of
  `AGENTS.md` with a map from task type to the documents and sections that
  task needs, and a rule to read a section or an ID, not a whole file. The
  rest of `AGENTS.md` stays always loaded. Moving blocks out of it was
  rejected: the candidates were 3,000–4,000 characters, which saves about
  1,000 tokens a session (estimate) and hides safety and process rules behind
  a link.
- **Verification:** a static estimate plus measured runs. The estimate is a
  table of the characters each scenario is directed to read, before and after.
  The measured runs are read-only: three scenarios (a small fix,
  `task-readiness`, implementing a `Ready` item), before and after, on Claude
  Code and on Codex. That is 12 runs, one per cell, reported as indicative and
  apart from the estimate. The agent that implements ID-60 starts them, and
  they spend the owner's subscription limits. Copilot is checked statically
  only.

Settled in Issue #156 and not decided again:

- one canonical `AGENTS.md` with the existing adapters;
- no new tooling or process layer without a concrete need, and this pass found
  none;
- Git and PR history and completed-task evidence are not startup reading;
- optimising how individual skills run is separate work;
- product behaviour and the triage model and spending configuration do not
  change.

## Unconfirmed proposals

For the recheck to settle; none is accepted.

- Task types in the map: small fix, implementing a backlog item,
  `task-readiness`, backlog sweep, PR review (the heaviest Codex sessions were
  reviews), production or release work.
- A measured run stops once the agent has gathered its context and listed
  what it read. A full readiness or implementation run would open a PR.
- No numeric saving is required. The criteria would require that no scenario
  is directed to read more than before, and that the constraints, the
  Definition of Done and the verification gate stay in `AGENTS.md`.
- Whether ID-60 still pays for itself. ID-59 removes the largest cost, and
  recent sessions did not read the whole list. The recheck should state the
  saving that remains on the post-ID-59 baseline; narrowing or cancelling the
  item is the owner's decision.

## Next step

After ID-59 is in `Done`, rerun `task-readiness` for ID-60: measure the
baseline on that `main`, write the criteria and set `Ready`.
