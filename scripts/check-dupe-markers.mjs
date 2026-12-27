// Duplicate-marker check for `jscpd:ignore-start` markers under src/:
//  1. every start carries a reason: `jscpd:ignore-start -- <reason>`;
//  2. every start has a matching `jscpd:ignore-end` in the same file, and no end stands alone;
//  3. no file holds more starts than scripts/dupe-markers-baseline.json allows, and the
//     baseline lists no file whose count is now lower (stale), so markers only shrink;
//  4. src/ holds at least one file to scan.
// `--write-baseline` regenerates the baseline; never edit it by hand.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const args = process.argv.slice(2);
const writeBaseline = args.includes('--write-baseline');
const root = resolve(args.find((arg) => !arg.startsWith('--')) ?? process.cwd());
const baselinePath = join(root, 'scripts', 'dupe-markers-baseline.json');

function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name))
      out.push(full);
  }
  return out;
}

const files = walk(join(root, 'src'));
if (files.length === 0) {
  console.error('No .ts or .tsx files found under src: nothing was checked.');
  process.exit(1);
}

const problems = [];
const counts = {}; // path -> number of start markers
for (const file of files) {
  const path = relative(root, file).split(sep).join('/');
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  let starts = 0;
  let open = 0;
  lines.forEach((line, index) => {
    if (line.includes('jscpd:ignore-start')) {
      starts += 1;
      open += 1;
      if (!/jscpd:ignore-start\s+--\s+\S/.test(line))
        problems.push(`${path}:${index + 1} jscpd:ignore-start has no "-- <reason>".`);
    } else if (line.includes('jscpd:ignore-end')) {
      if (open === 0)
        problems.push(`${path}:${index + 1} jscpd:ignore-end with no jscpd:ignore-start.`);
      else open -= 1;
    }
  });
  if (open > 0) problems.push(`${path} has a jscpd:ignore-start with no jscpd:ignore-end.`);
  if (starts > 0) counts[path] = starts;
}

// Code-point order, so the baseline is the same on every machine and locale.
const sorted = Object.fromEntries(
  Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
);

if (writeBaseline) {
  writeFileSync(baselinePath, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`Wrote ${Object.keys(sorted).length} files to scripts/dupe-markers-baseline.json`);
  process.exit(0);
}

const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : {};
for (const [path, count] of Object.entries(sorted))
  if (count > (baseline[path] ?? 0))
    problems.push(
      `New jscpd:ignore marker in ${path}. Write the code once instead; a marker needs an agreed reason.`,
    );
const stale = Object.entries(baseline).filter(([path, count]) => (sorted[path] ?? 0) < count);
if (stale.length > 0) {
  for (const [path] of stale)
    problems.push(`Stale entry in scripts/dupe-markers-baseline.json: ${path} has fewer markers.`);
  problems.push('Fix: run `node scripts/check-dupe-markers.mjs --write-baseline`.');
}

if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
