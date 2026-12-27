// Contract map check for docs/ROADMAP.md ("Domain rules" table):
//  1. every folder under src/domain has a row;
//  2. every name a file outside src/domain imports from `@/domain` is backticked in the row
//     of the folder that exports it, unless it is in scripts/contract-map-baseline.json;
//  3. a name two features import from `src/shared/lib/<file>` or `src/db/repositories/<file>` is
//     backticked anywhere in docs/ROADMAP.md (see contract-map-shared.mjs), unless baselined;
//  4. the baseline holds no stale entries (name gone, or now backticked), so it only shrinks;
//  5. a name written with its file, `name` (`path.ts`), in any table row is exported by that file
//     (see contract-map-homes.mjs); never baselined.
// `--write-baseline` regenerates the baseline; never edit it by hand.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { homeFaults } from './contract-map-homes.mjs';
import { exportedNames, sharedGaps } from './contract-map-shared.mjs';

const args = process.argv.slice(2);
const writeBaseline = args.includes('--write-baseline');
const root = resolve(args.find((arg) => !arg.startsWith('--')) ?? process.cwd());
const baselinePath = join(root, 'scripts', 'contract-map-baseline.json');

const roadmap = readFileSync(join(root, 'docs', 'ROADMAP.md'), 'utf8');
const section = roadmap.split(/^### Domain rules.*$/m)[1]?.split(/^### /m)[0] ?? '';
const rows = section.split(/\r?\n/).filter((line) => line.startsWith('|'));

const rowNames = new Map(); // folder -> Set of every backticked name in its row
for (const row of rows) {
  const names = [...row.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  const firstCell = [...(row.split('|')[1] ?? '').matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  for (const folder of firstCell)
    rowNames.set(folder, new Set([...(rowNames.get(folder) ?? []), ...names]));
}

function walk(dir, keep) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') out.push(...walk(full, keep));
    } else if (keep(entry.name)) out.push(full);
  }
  return out;
}

const isSource = (name) => /\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name);
const domainDir = join(root, 'src', 'domain');
const folders = readdirSync(domainDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== '__tests__')
  .map((entry) => entry.name);

const missing = folders.filter((name) => !rowNames.has(name));
if (missing.length > 0) {
  console.error('src/domain folders with no row in the docs/ROADMAP.md contract map:');
  for (const name of missing) console.error(`  ${name}`);
  process.exit(1);
}

const exportedBy = new Map(); // name -> Set of folders
const addExport = (name, folder) => {
  if (!exportedBy.has(name)) exportedBy.set(name, new Set());
  exportedBy.get(name).add(folder);
};
for (const folder of folders) {
  for (const file of walk(join(domainDir, folder), (n) => n.endsWith('.ts') && isSource(n))) {
    for (const name of exportedNames(readFileSync(file, 'utf8'))) addExport(name, folder);
  }
}

const imported = new Set();
const importRe =
  /(?:import|export)\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]@\/domain(?:\/[^'"]*)?['"]/g;
for (const file of walk(join(root, 'src'), isSource)) {
  if (file.startsWith(domainDir + sep)) continue;
  for (const [, list] of readFileSync(file, 'utf8').matchAll(importRe))
    for (const item of list.split(',')) {
      const name = item
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)[0];
      if (name) imported.add(name);
    }
}

const unnamed = []; // "folder: name" for shared names missing from their row
for (const name of [...imported].sort())
  for (const folder of [...(exportedBy.get(name) ?? [])].sort())
    if (!rowNames.get(folder).has(name)) unnamed.push(`${folder}: ${name}`);
unnamed.push(...sharedGaps(root, roadmap, walk(join(root, 'src'), isSource)));
unnamed.sort();

if (writeBaseline) {
  writeFileSync(baselinePath, `${JSON.stringify(unnamed, null, 2)}\n`);
  console.log(`Wrote ${unnamed.length} names to scripts/contract-map-baseline.json`);
  process.exit(0);
}

const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : [];
const known = new Set(baseline);
const fresh = unnamed.filter((entry) => !known.has(entry));
const current = new Set(unnamed);
const stale = baseline.filter((entry) => !current.has(entry));

if (fresh.length > 0) {
  console.error('Shared domain names missing from the docs/ROADMAP.md contract map:');
  for (const entry of fresh) console.error(`  ${entry}`);
  console.error('Fix: name it in backticks in the `<folder>` row of docs/ROADMAP.md.');
  console.error('(A shared/lib or db/repositories entry: backtick the name anywhere in the map.)');
}
if (stale.length > 0) {
  console.error(
    'Stale entries in scripts/contract-map-baseline.json (renamed, removed or now named):',
  );
  for (const entry of stale) console.error(`  ${entry}`);
  console.error('Fix: run `node scripts/check-domain-contract-map.mjs --write-baseline`.');
}
const wrongHomes = homeFaults(root, roadmap, walk(join(root, 'src'), isSource));
if (wrongHomes.length > 0) {
  console.error('Wrong homes in the docs/ROADMAP.md contract map:');
  for (const fault of wrongHomes) console.error(`  ${fault}`);
  console.error('Fix: write the file that exports the name now, or take the old mention out.');
}
if (fresh.length > 0 || stale.length > 0 || wrongHomes.length > 0) process.exit(1);
