// Fails when SQL keywords appear in src/db/hooks. SQL lives in src/db/repositories;
// a hook calls a repository. Comments are ignored; the keywords are matched in
// upper case, as every statement in the repository files is written. Fails too when
// src/db/hooks holds no file to scan.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? process.cwd());
const hooksDir = join(root, 'src', 'db', 'hooks');
const SQL = /\b(SELECT|INSERT|UPDATE|DELETE)\b/;

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (/\.tsx?$/.test(entry.name)) yield path;
  }
}

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

let scanned = 0;
const hits = [];
for (const file of walk(hooksDir)) {
  scanned += 1;
  stripComments(readFileSync(file, 'utf8'))
    .split(/\r?\n/)
    .forEach((line) => {
      if (SQL.test(line)) hits.push(`${relative(root, file)}: ${line.trim()}`);
    });
}

if (scanned === 0) {
  console.error('No .ts or .tsx files found under src/db/hooks: nothing was checked.');
  process.exit(1);
}

if (hits.length > 0) {
  console.error('SQL found in src/db/hooks. Move it to src/db/repositories:');
  for (const hit of hits) console.error(`  ${hit}`);
  process.exit(1);
}
