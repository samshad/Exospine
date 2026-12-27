# Drift review (brief for a review subagent)

Inputs from the orchestrator: `{branch}` (the integration branch, with `origin/master` just merged in), `{old-base}` (the master sha it last merged before this one), `{notes}` (the run's notes folder).

Another spec landed on `master` while this run was building. You are checking that the run's own code still fits it: **drift** means the run uses a shape master has since replaced; a **duplicate** means two homes for one job. Read the contract map in `docs/ROADMAP.md` first.

## Steps

1. **What master changed.** List every shared helper, type, constant, query, component and file that `git diff {old-base} origin/master` adds, renames, moves or changes. Done when every changed shared symbol is listed.
2. **Drift.** For every symbol from step 1, search the run's own changes (`git diff origin/master...{branch}`) for its old name, old shape or a local copy. Each hit is a finding. Done when every listed symbol has been searched.
3. **Duplicates.** For every new helper, class, type, component, query, text set and test helper the run added, search all of `src/` for one with the same job (same SQL, same toast texts, same dialog model, same test wrapper). Each pair is a finding that names the one home to keep. Done when every new symbol has been searched.
4. **Contract map.** Every shared home the run added or moved is listed for the contract map in the handoffs. The lines go on `dev` after the merge. A home not listed is a finding.

## Output

Write `{notes}/drift-review.md`: one line per finding, giving file:line, what it repeats or drifts from, and the fix. Mark each **fix now** (behaviour and texts stay the same, and one home is clearly right) or **judgement** (a real choice between shapes). Reply with only the counts per step and the path.
