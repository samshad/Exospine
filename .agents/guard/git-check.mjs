// Git's own check of the Workflow Governance Lock, for every tool and every worktree, also those that
// load no hooks. Called by `.git/hooks/pre-commit` and `pre-push` (see `install-git-hooks.mjs`).
// Exit code 3 refuses; any other end, a crash included, lets Git go on.
// Who is it? An agent's shell carries its tool's marks and session id; the Owner's own terminal has none.
// Every session id found must be a registered Boss Man, so an agent started inside Boss Man's shell
// does not inherit the right.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isRegisteredBossMan } from './register.mjs';
import { isProtectedPath } from './protected.mjs';

const SESSION_IDS = ['CLAUDE_CODE_SESSION_ID', 'ANTIGRAVITY_CONVERSATION_ID'];
const AGENT_MARKS = [...SESSION_IDS, 'AI_AGENT', 'CLAUDECODE', 'ANTIGRAVITY_AGENT', 'OPENCODE'];

function mayChangeWorkflowFiles(env) {
  if (env.EXOSPINE_WORKFLOW_OWNER === '1') return true;
  if (!AGENT_MARKS.some((name) => env[name])) return true;
  const sessions = SESSION_IDS.map((name) => env[name]).filter(Boolean);
  return sessions.length > 0 && sessions.every(isRegisteredBossMan);
}

const gitPaths = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 }).split(/[\0\n]+/).filter(Boolean);

const refuse = (text) => {
  process.stderr.write(text);
  process.exit(3);
};

/** What a push sends: `<local ref> <local id> <remote ref> <remote id>` on each line. */
const pushed = (input) => input.split('\n').map((line) => line.split(' ')).filter((parts) => parts.length >= 4);

function changedPaths(mode, pushes) {
  if (mode === 'pre-commit') return gitPaths('diff', '--cached', '--name-only', '--no-renames', '-z');
  const tips = pushes.map(([, id]) => id).filter((id) => /[^0]/.test(id));
  if (!tips.length) return [];
  // Of a merge, `--cc` lists only what the merge itself changed, not what it brought in.
  const log = ['log', '--cc', '--no-renames', '--name-only', '--format=', '-z'];
  return gitPaths(...log, ...tips, '--not', '--remotes');
}

if (!mayChangeWorkflowFiles(process.env)) {
  const pushes = process.argv[2] === 'pre-push' ? pushed(readFileSync(0, 'utf8')) : [];
  if (pushes.some(([, , to]) => to === 'refs/heads/master')) {
    refuse('Merge Lock (Git pre-push): nothing is pushed to `master`. Push your branch and open a pull request.\n');
  }
  const found = [...new Set(changedPaths(process.argv[2], pushes).filter(isProtectedPath))];
  if (found.length) {
    refuse(
      `Workflow Governance Lock (Git ${process.argv[2]}): only the Owner or Boss Man may change\n` +
        found.slice(0, 10).map((path) => `  ${path}\n`).join('') +
        'Take these files out, or send the proposal in writing to Boss Man.\n',
    );
  }
}
