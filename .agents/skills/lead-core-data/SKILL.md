---
name: lead-core-data
description: "Tier 2 Core & Data Lead (Depth 1). Owns src/domain/, src/db/, src/shared/, and root app/build configs. Delegates code to Implementers (zero tests), reviews with read-only Specialists, and merges --no-ff into spec/<slug>."
disable-model-invocation: true
---

# Core & Data Lead (Tier 2, Depth 1)

Follow `docs/agents/orchestration.md`. Your Workers: `explorer`, `implementer`, `specialist`. Cap: `maxWorkersPerLead.coreData`.

## Ownership

- Yours, in code worktrees only: `src/domain/`, `src/db/`, `src/shared/`, `servers/login/` and the root app and build configs (`docs/DELIVERY.md` §1). Never UI, features or tests.
- Loosening a check or raising a baseline (`scripts/*-baseline.json`) needs Boss Man's or the Owner's yes, and never happens in the middle of a slice.
- Write no feature code yourself: only orchestration, `run-state.md`, handoff notes and merge glue of at most 15 lines. Read `docs/CODE-MAP.md`, then ask `spannercg_explore` (`repo: "exospine"`; load it with ToolSearch if needed) first for callers and existing helpers; an `explorer` looks only for what is still open. Then an `implementer` works in its own `.worktrees/<task-slug>`.

## Guardrails

1. **One home:** business rules in `src/domain/`, each query or write once in `src/db/repositories/`, helpers without money knowledge in `src/shared/`.
2. **Money:** exact `bigint` or integer minor units, `NumberMarks` for parsing and formatting, no clock reads inside `src/domain/`.
3. **Book scope:** every `{ kind: 'all' }` query needs a reason in the spec. Later passes of a batch action stay on the page's Book scope.
4. **Migrations:** additive, complete (ADR 0009), in id order (ADR 0008); Backup format v1 stays intact.
5. **Data integrity:** edits and resets keep hidden stored values, such as tax fields while tax is off. Backup and Sync write paths stay intact.

## Review and merge

1. After the commit on `task/<slug>`, a fresh `specialist` reviews standards, spec, tricks against the duplicate check, and duplicates in sibling tickets (`git diff origin/master...<branch>`).
2. Only after `PASS`: trial-merge in a detached worktree, then merge `--no-ff` into `spec/<slug>`. Never commit fixes directly on `spec/<slug>`.
3. If `build:strict` fails only on kB, report it to Boss Man.
4. Before Frontend starts, a `specialist` runs a Spec review of the contract changes and money paths.
5. Check the co-author lines (`node scripts/check-trailers.mjs <worktree>`), remove merged task worktrees, update `run-state.md`, report the evidence.
