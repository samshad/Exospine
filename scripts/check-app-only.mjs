// Fails when the checked-out commit holds a file that only the branch dev has: docs, agent
// rules, skills and their scripts. master holds the app alone. CI runs it on every pull
// request to master; `npm run check` does not, since dev has these files by design. Fails
// too when git cannot list the files, or lists none.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(process.argv[2] ?? process.cwd());
const FOLDERS = ['docs/', '.agents/', '.claude/'];
const FILES = new Set([
  'AGENTS.md',
  'CLAUDE.md',
  'GLOSSARY.md',
  'skills-lock.json',
  'scripts/check-domain-contract-map.mjs',
  'scripts/check-trailers.mjs',
  'scripts/check-trailers.test.mjs',
  'scripts/context-size-hook.test.mjs',
  'scripts/contract-map-baseline.json',
  'scripts/contract-map-homes.mjs',
  'scripts/contract-map-shared.mjs',
  'scripts/contract-map.test.mjs',
  'scripts/no-stuck-prompts-hook.test.mjs',
  'scripts/tsc-build-mode-hook.test.mjs',
  'scripts/worktree.ps1',
]);

// -z: without it git quotes and escapes unusual names.
const listed = spawnSync('git', ['ls-tree', '-r', '--name-only', '-z', 'HEAD'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
const paths = listed.status === 0 ? listed.stdout.split('\0').filter(Boolean) : [];

if (paths.length === 0) {
  const why = listed.error?.message ?? listed.stderr;
  if (why) console.error(why.trim());
  console.error('No file found in the checked-out commit: nothing was checked.');
  process.exit(1);
}

const hits = paths.filter(
  (path) => FILES.has(path) || FOLDERS.some((folder) => path.startsWith(folder)),
);

if (hits.length > 0) {
  console.error('These files belong on the branch dev, not on master:');
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}
