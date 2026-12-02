# ID-61 Evaluate AIHero skills

Temporary design context, from Issue #152. `State = Design`: which skills to
adopt and where adopted skills are stored are open, and no candidate has been
tried in this repository. Readiness ran on 2026-12-02 against `main` at
`72e182d`. After the trials below, rerun `task-readiness`; durable decisions
then move to permanent documentation and this file is deleted.

## Confirmed facts

- Issue #152 asks to bring Matt Pocock's skills (`aihero.dev/skills`) into the
  repository to raise development quality. The owner set the Level to `High`.
  The accepted triage context: follow the `.claude/skills/` layout with
  `.agents/skills/` symlinks, do not duplicate or contradict existing skills,
  check the licence. ID-23 is the closest item.
- Upstream is `mattpocock/skills`, MIT, read at commit `fe3b143` (2026-11-30,
  plugin version 1.3.2). The promoted set is 27 skills: 16 user-invoked and 11
  model-invoked. `in-progress/` (beta) and `misc/` (frozen) are outside it.
- The set assumes its author's process. `setup-matt-pocock-skills` writes an
  `## Agent skills` block into `CLAUDE.md` when that file exists, and
  `docs/agents/*.md`. Specs and tickets live in the issue tracker under labels
  such as `ready-for-agent`. Domain docs are a root `GLOSSARY.md` and
  `docs/adr/`.
- On record here: `docs/backlog.md` is the single source of truth for work
  items and Issues are the raw inbox (`docs/12-ai-first.md`); skills are
  canonical in `.claude/skills/` and change through PRs a human approves
  (`AGENTS.md`, `docs/12-ai-first.md`); `CLAUDE.md` only imports `AGENTS.md`;
  the domain docs are `docs/glossary.md` and `docs/06-decisions.md`.
- Preliminary grouping, by reading only: 14 skills were read in full, the rest
  in part or by description. It is not a verdict.
  - Standalone, usable without the setup skill (10): `grilling`, `grill-me`,
    `tdd`, `diagnosing-bugs`, `codebase-design`, `prototype`, `research`,
    `wizard`, `writing-for-agents`, `to-questionnaire`.
  - Built on the tracker flow (8): `setup-matt-pocock-skills`, `triage`,
    `to-spec`, `to-tickets`, `wayfinder`, `implement`, `implement-spec`,
    `ask-matt`.
  - Same name or purpose as a repository skill, a Claude Code built-in or the
    PR template (4): `retro`, `handoff`, `code-review`, `pr`.
  - Written for the upstream docs layout (4): `domain-modeling`,
    `grill-with-docs`, `improve-codebase-architecture`, `wait-what`.
  - Not about developing this repository (1): `teach`.
- Dependencies among the candidates: `grill-me` only calls `grilling`, and
  `tdd` calls `codebase-design` for its vocabulary.
- Distribution, as documented on 2026-12-02 and not run here:
  - The managed plugin installs all 27 skills, once per user and per agent,
    and updates itself. Claude Code's `skillOverrides` does not apply to plugin
    skills, and no documented setting selects a subset.
  - The `skills` installer (`npx skills add`) writes each copy to
    `.agents/skills/<name>`, links `.claude/skills/<name>` to it and records
    the commit in `skills-lock.json`. That is the reverse of this repository's
    layout.
- A skill of the same name on a machine, as documented on 2026-12-02:
  - Claude Code reads `~/.claude/skills`, and a personal skill wins over the
    repository one. Plugin skills are namespaced, so both load.
  - Codex reads `~/.agents/skills`. Skills of one name are not merged and both
    can appear; which one runs is not stated. Its page was read only in part.
  - Copilot reads `~/.copilot/skills` and `~/.agents/skills`. The same-name
    case is not described.
- The case is real: one of the owner's machines has the upstream set installed
  globally (39 skills in `~/.agents/skills`, commit `bbadaa6`), so `retro` and
  `handoff` exist there both globally and in the repository.

## Accepted by the owner

- State `Design`. The list of skills is decided after trial runs on real
  tasks, not by reading alone.
- Trials: `tdd` with `codebase-design`, `diagnosing-bugs`, `grilling` with
  `grill-me`, and `wizard`. The other standalone candidates
  (`writing-for-agents`, `prototype`, `research`, `to-questionnaire`) get a
  verdict by reading when readiness is rerun.

## Open owner decisions

1. Storage: where adopted skills live. The owner's position so far: skills
   belong in the repository, but development runs on several machines, and
   some have skills installed locally while others do not. Undecided: what
   happens to a global copy of the same name once a skill is adopted.
2. The list: for each skill, adopt as is, adapt, borrow an idea into an
   existing repository skill, or reject.

## Proposals (not accepted)

- Storage: a copy in `.claude/skills/<name>/` with the `.agents/skills/<name>`
  symlink, taken from a pinned upstream commit, adapted to this repository,
  with the MIT notice kept. One source per skill: on a machine that works with
  this repository, the owner removes the global copy of each adopted skill. A
  machine with nothing installed needs no action. Renaming the repository copy
  does not remove the duplicate: both would be listed side by side.
- Fit bar for a verdict: the skill does not contradict `AGENTS.md`; it does
  not duplicate a repository skill or a built-in; it works without
  `setup-matt-pocock-skills` and without skills that are not adopted; it meets
  a named need of this repository; the cost of its always-loaded description
  is stated.
- The tracker-flow group is rejected as a set on the record above. Changing
  the backlog, the triage or the docs layout to fit the upstream flow is a
  separate Issue.
- `in-progress/` and `misc/` are not evaluated.
- Evaluation and adoption stay one item for now; the rerun decides whether to
  split.

## Trials

Each trial is the ordinary session for its backlog item, started by the owner,
with the skill added. Nothing starts by itself.

- `tdd` with `codebase-design`, on ID-8 or ID-20, both `Ready`. Are tests from
  a red-green loop at agreed seams better than tests written from the
  criteria?
- `diagnosing-bugs`, on ID-24, `Ready`. Does a reproducing loop before any
  hypothesis find the cause sooner?
- `grilling` with `grill-me`, on a readiness pass with open owner decisions,
  such as ID-48. Do rounds of questions with a recommended answer work better
  than how `task-readiness` asks now?
- `wizard`, on an owner-operated item, such as ID-62 after its readiness. Is a
  step-by-step bash wizard easier for the owner than written instructions?

Every trial follows the same rules:

- The trial uses the upstream skill unchanged, and the session states which
  copy and commit it used. Nothing from a trial is committed: a copy placed in
  the repository stays untracked and is removed afterwards.
- `AGENTS.md` and the item's acceptance criteria win over the skill. A
  contradiction is a finding to report.
- The owner can stop a trial at any point; the session then continues without
  the skill.
- The session ends with observations, and the item's PR description carries
  them: what the skill made the agent do differently, where it contradicted
  `AGENTS.md` or the criteria, what it cost in owner time, and whether the
  owner wants it again.
- One trial per candidate. The evidence is qualitative: there is no control
  run.

## Rerunning readiness

Rerun `task-readiness` when the trials are done, or earlier if the owner has
seen enough. With the trial PRs as input it gives a verdict for each of the 27
skills, settles the two open decisions and ends as `Ready` with acceptance
criteria for the adoption, `Design` with what is still open, or a split
proposed through intake.
