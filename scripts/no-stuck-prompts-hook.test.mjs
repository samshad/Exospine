// Tests for .claude/hooks/no-stuck-prompts.mjs, run with `node --test scripts`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '.claude',
  'hooks',
  'no-stuck-prompts.mjs',
);

function run(command) {
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
  const result = spawnSync(process.execPath, [HOOK], { input, encoding: 'utf8' });
  return { code: result.status, err: result.stderr };
}

describe('no-stuck-prompts hook', () => {
  const denied = {
    heredoc: "cat > .tmp/a.txt <<'EOF'\nhello\nEOF",
    'multi-line python -c': 'python -c "import os\nprint(1)"',
    'multi-line node -e': "node -e 'const a = 1;\nconsole.log(a)'",
    'rm with cd': 'cd .tmp && rm a.txt',
    'Remove-Item with Set-Location': 'Set-Location .tmp; Remove-Item a.txt',
    'rm with a glob': 'rm -f .tmp/*.log',
    'Remove-Item with a variable': 'Remove-Item $path -Force',
  };
  for (const [name, command] of Object.entries(denied)) {
    it(`denies ${name}`, () => {
      const result = run(command);
      assert.equal(result.code, 2);
      assert.match(result.err, /Edit or Write tool/);
    });
  }

  const allowed = {
    'git commit -F': 'git commit -F .tmp/m3.4/commit.txt',
    'gh --body-file':
      'gh pr create --base master --head spec/x --title "T" --body-file .tmp/m3.4/pr.md',
    'git worktree remove of a quoted path':
      'git worktree remove "C:/my projects/exospine/.worktrees/m3.4-retro"',
    'one-line node -e': 'node -e "console.log(1)"',
    'rm of one plain path': 'rm "C:/my projects/exospine/.tmp/a.txt"',
    'implement-spec cleanup loop': [
      'git worktree list --porcelain | while IFS= read -r line; do',
      '  case "$line" in "worktree "*/.worktrees/*)',
      '    wt="${line#worktree }"',
      '    git worktree remove "$wt" 2>/dev/null && continue',
      '    if git -C "$wt" diff --quiet && [ -z "$(git -C "$wt" ls-files --others --exclude-standard)" ]; then',
      '      git worktree remove --force "$wt"',
      '    else',
      '      echo "KEEP $wt: real changes, look before removing"',
      '    fi ;;',
      '  esac',
      'done',
      'git branch --merged "spec/x" --format=\'%(refname:short)\' | grep -v -x "spec/x" | while IFS= read -r b; do git branch -d "$b"; done',
      'git worktree prune',
    ].join('\n'),
  };
  for (const [name, command] of Object.entries(allowed)) {
    it(`allows ${name}`, () => {
      assert.equal(run(command).code, 0);
    });
  }
});
