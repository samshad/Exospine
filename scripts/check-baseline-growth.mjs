// Fails when scripts/main-modules-baseline.json holds an entry that the same file
// at <ref> (default origin/master) does not: the baseline only shrinks. The way
// out is to lazy-load the module (lazyNamed / lazyRoute) or cut the eager import;
// a start module that is split or renamed goes into ALLOWED below. Fails too when
// git cannot read the file at <ref>, as nothing was compared then. Not a step of
// `npm run check`: the push run and the deploy job check out one commit and have
// no origin/master; CI runs it on pull requests.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Path to reason, for a start module that is split or renamed. An entry here passes.
const ALLOWED = new Map([]);

const BASELINE = 'scripts/main-modules-baseline.json';
const root = resolve(process.argv[2] ?? process.cwd());
// || not ??: with an empty ref git show reads the index, comparing the file with itself.
const ref = process.argv[3] || 'origin/master';

const current = JSON.parse(readFileSync(join(root, BASELINE), 'utf8'));

const shown = spawnSync('git', ['show', `${ref}:${BASELINE}`], { cwd: root, encoding: 'utf8' });
if (shown.error || shown.status !== 0) {
  console.error(`Could not read ${BASELINE} at ${ref}, so the baseline was not compared.`);
  console.error(shown.error?.message ?? shown.stderr.trim());
  process.exit(1);
}

const known = new Set(JSON.parse(shown.stdout));
const added = current.filter((entry) => !known.has(entry) && !ALLOWED.has(entry));

if (added.length > 0) {
  console.error(`${BASELINE} has entries that are not at ${ref}. The baseline only shrinks.`);
  console.error('Lazy-load each one (lazyNamed / lazyRoute) or cut the eager import:');
  for (const entry of added) console.error(`  ${entry}`);
  process.exit(1);
}
