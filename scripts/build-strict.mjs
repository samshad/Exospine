// `vite build` that fails on any Vite warning. Vite prints warnings (chunk
// size, unresolved assets) but exits 0; a line carrying the `(!)` marker makes
// this script exit 1, so `npm run check` stays at zero warnings. It also fails
// when the main chunk holds a feature or repository module that is not in
// scripts/main-modules-baseline.json, or grows past its size budget
// (scripts/chunk-budget.mjs). It prints every problem it finds.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chunkBudgetProblems } from './chunk-budget.mjs';

const viteDir = dirname(createRequire(import.meta.url).resolve('vite/package.json'));
const viteBin = join(viteDir, 'bin', 'vite.js');
const child = spawn(process.execPath, [viteBin, 'build', ...process.argv.slice(2)], {
  stdio: ['inherit', 'pipe', 'pipe'],
});

let warned = false;
const pipe = (stream, sink) => {
  let tail = '';
  stream.on('data', (chunk) => {
    sink.write(chunk);
    const lines = (tail + chunk.toString()).split(/\r?\n/);
    tail = lines.pop() ?? '';
    if (lines.some((line) => line.includes('(!)'))) warned = true;
  });
  stream.on('end', () => {
    if (tail.includes('(!)')) warned = true;
  });
};
pipe(child.stdout, process.stdout);
pipe(child.stderr, process.stderr);

child.on('close', (code) => {
  if (code === 0 && warned) {
    process.stderr.write('\nbuild-strict: Vite reported a (!) warning; failing the build.\n');
    process.exit(1);
  }
  if (code === 0) {
    const problems = chunkBudgetProblems(join(dirname(fileURLToPath(import.meta.url)), '..'));
    if (problems.length) {
      process.stderr.write(`\n${problems.join('\n\n')}\n`);
      process.exit(1);
    }
  }
  process.exit(code ?? 1);
});
