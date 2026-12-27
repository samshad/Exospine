# Worktrees (Windows & `agy`)

Every implementation task runs in its own Git worktree under `.worktrees/<task-slug>`, branched from `spec/<slug>`. The main checkout stays on `dev`, so run every command here from it.

## The spec branch

`spec/<slug>` starts from `origin/master`, never from `dev`, and has its own worktree for merges and checks:

```powershell
git fetch origin
git worktree add --no-track -b spec/<slug> .worktrees/<slug>-int origin/master
cmd /c mklink /J .worktrees\<slug>-int\node_modules node_modules
```

A code worktree holds no docs, rules, hooks or skills. Start the session in the main checkout, and read the docs there.

## Script

`pwsh scripts/worktree.ps1 add <task-slug> <spec-branch>` creates the worktree and junction; `pwsh scripts/worktree.ps1 remove <task-slug> <spec-branch>` drops the junction first, then the worktree, then the branch when it is merged into the spec branch. The manual steps below are what it runs.

## Setup

Create the worktree from the main checkout, then link `node_modules` via an NTFS junction so `npm run check` runs without `npm ci`:

```powershell
git worktree add --no-track -b task/<task-slug> .worktrees/<task-slug> spec/<slug>
cmd /c mklink /J .worktrees\<task-slug>\node_modules node_modules
```

## Teardown

Remove the junction **before** removing the worktree (otherwise `git worktree remove` fails or touches linked contents):

```powershell
cmd /c rmdir .worktrees\<task-slug>\node_modules
git worktree remove --force .worktrees/<task-slug>
git merge-base --is-ancestor task/<task-slug> spec/<slug> && git branch -D task/<task-slug>
```

`git branch -d` refuses here, since it compares with `dev`. The last line deletes the branch only when it is merged into the spec branch.

## Sandbox note

On Windows, `git` write commands (`checkout`, `worktree`, `commit`, `merge`, `push`) and `gh` CLI commands hit `Access is denied` on `.git/index.lock` or `gh` config inside the sandbox. Run those commands with `BypassSandbox: true`; keep file edits and `npm run check` inside the sandbox.
