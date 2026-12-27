# Create or remove a task worktree under .worktrees/, with the node_modules junction.
# Usage (from the main checkout; git writes need the sandbox bypass on Windows):
#   pwsh scripts/worktree.ps1 add <task-slug> <base-branch>
#   pwsh scripts/worktree.ps1 remove <task-slug> <base-branch>
param(
  [Parameter(Mandatory)][ValidateSet('add', 'remove')][string]$Action,
  [Parameter(Mandatory)][string]$Slug,
  [string]$Base
)
$ErrorActionPreference = 'Stop'
$root = git rev-parse --show-toplevel
$wt = Join-Path $root ".worktrees/$Slug"
$branch = "task/$Slug"

if (-not $Base) { throw "$Action needs the base branch, e.g. spec/m2.5-overview" }

if ($Action -eq 'add') {
  git -C $root worktree add --no-track -b $branch $wt $Base
  if ($LASTEXITCODE) { exit $LASTEXITCODE }
  cmd /c mklink /J "$wt\node_modules" "$root\node_modules" | Out-Null
  Write-Output "ready: $wt ($branch from $Base)"
  exit 0
}

# remove: drop the junction first so git never walks into the shared node_modules.
if (Test-Path "$wt\node_modules") { cmd /c rmdir "$wt\node_modules" }
git -C $root worktree remove --force $wt
git -C $root worktree prune
# The main checkout stands on dev, so `branch -d` would refuse: look at the base branch instead.
git -C $root merge-base --is-ancestor $branch $Base
if ($LASTEXITCODE) {
  Write-Output "removed: $wt (kept $branch, it is not merged into $Base)"
  exit 1
}
git -C $root branch -D $branch
Write-Output "removed: $wt ($branch)"
