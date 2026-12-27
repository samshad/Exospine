// PreToolUse hook (Bash, PowerShell): refuses `git stash`.
// Stashes are shared by every worktree, so one agent's pop takes another agent's work.
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const command = String(input.tool_input?.command ?? '');

// `git`, then any options (`-C <dir>`, `-c k=v`), then the `stash` subcommand.
const GIT_STASH = /(^|[\s;&|(`])git(\s+-{1,2}[\w-]+(=\S+|\s+("[^"]*"|'[^']*'|[^\s-]\S*))?)*\s+stash\b/;

if (GIT_STASH.test(command)) {
  process.stderr.write(
    'git stash is shared by every worktree here, so it is blocked. ' +
      'To run a test against the old code, check the files out with ' +
      '`git show <branch>:<path>`, run it, then restore them; ' +
      'to set work aside, commit it on your task branch.\n',
  );
  process.exit(2);
}
