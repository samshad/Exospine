// Checks the three co-author trailers that AGENTS.md ("Commit co-authors") asks for
// on every commit in origin/master..HEAD:
// - a commit GitHub committed (committer noreply@github.com, e.g. "Update branch") is skipped;
// - a non-merge commit with none of the three is skipped (the owner's own commits);
// - a merge commit with none of the three fails (an agent's sync merge);
// - any commit with one or two of the three fails.
// Passes with nothing to check when origin/master is missing or the range is empty.
// Only `dev` holds this script. Run it from the main checkout and name the worktree to check:
// `node scripts/check-trailers.mjs .worktrees/<slug>`; with no path it checks the checkout itself.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(process.argv[2] ?? process.cwd());
const TRAILERS = [
  'Co-authored-by: Gemini Code Assist <gemini-code-assist[bot]@users.noreply.github.com>',
  'Co-authored-by: Antigravity for GitHub <334007313+antigravity-for-github[bot]@users.noreply.github.com>',
  'Co-authored-by: Claude <noreply@anthropic.com>',
];

const git = (...args) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });

if (git('rev-parse', '--verify', '--quiet', 'origin/master^{commit}').status !== 0) {
  console.log('check-trailers: no origin/master here, so no commits to check.');
  process.exit(0);
}

const log = git('log', '--format=%H%x00%P%x00%ce%x00%B%x1e', 'origin/master..HEAD');
if (log.status !== 0) {
  console.error(`check-trailers: git log failed.\n${log.stderr}`);
  process.exit(1);
}

const lower = (line) => line.trim().toLowerCase();
const missing = [];
for (const record of log.stdout.split('\x1e')) {
  const [sha, parents = '', committer = '', body = ''] = record.trim().split('\0');
  if (!sha || lower(committer) === 'noreply@github.com') continue;
  const lines = new Set(body.split(/\r?\n/).map(lower));
  const absent = TRAILERS.filter((trailer) => !lines.has(lower(trailer)));
  const merge = parents.split(' ').filter(Boolean).length > 1;
  if (absent.length === TRAILERS.length && !merge) continue;
  if (absent.length > 0)
    missing.push(`  ${sha.slice(0, 12)} lacks:\n${absent.map((t) => `    ${t}`).join('\n')}`);
}

if (missing.length > 0) {
  console.error(
    'Commits in origin/master..HEAD lack the AGENTS.md co-author trailers. Amend or reword them (merges too, with -m):',
  );
  console.error(missing.join('\n'));
  process.exit(1);
}
