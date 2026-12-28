// Main chunk checks for build-strict. The main chunk is the entry script that
// dist/index.html loads.
// 1. Module check (the real guard): the main chunk may not hold a feature
//    component, model or hook (src/features/*/{components,model,hooks}/) or a
//    repository (src/db/repositories/) that is not in the shrink-only
//    scripts/main-modules-baseline.json (scripts/check-baseline-growth.mjs
//    enforces that); a baseline entry no longer in the main chunk fails as stale.
//    The module list comes from dist/main-modules.json, written by
//    scripts/main-modules-plugin.ts.
// 2. Size check (a backstop): the chunk may grow at most BUDGET_KB over
//    scripts/chunk-baseline.json, whose "reason" starts with "<n> kB: " and says
//    why the chunk has that size. Sizes are kB as Vite prints them (1 kB = 1000
//    bytes).
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const BUDGET_KB = 10;

const GUARDED = /^src\/(features\/[^/]+\/(components|model|hooks)\/|db\/repositories\/)/;

/** Module problems as messages: guarded modules not in the baseline, and stale baseline entries. */
export function mainModuleProblems(modules, baseline, importers = {}) {
  const inMain = new Set(modules);
  const known = new Set(baseline);
  const problems = [];
  for (const id of modules.filter((m) => GUARDED.test(m) && !known.has(m))) {
    const chain = importers[id] ?? [];
    const via = chain.length ? ` (imported by ${chain.join(' <- ')})` : '';
    problems.push(
      `build-strict: ${id} is in the main chunk${via}. Lazy-load it (lazyNamed / lazyRoute) or cut the eager import.`,
    );
  }
  for (const id of baseline.filter((m) => !inMain.has(m))) {
    problems.push(
      `build-strict: ${id} is in scripts/main-modules-baseline.json but no longer in the main chunk. Remove it from the baseline (it only shrinks).`,
    );
  }
  return problems;
}

/** Returns the problems of the main chunk, as messages; empty when it passes. */
export function chunkBudgetProblems(root) {
  const html = readFileSync(join(root, 'dist', 'index.html'), 'utf8');
  const entry = /<script[^>]*type="module"[^>]*src="\/?([^"]+\.js)"/.exec(html)?.[1];
  if (!entry)
    return [
      'build-strict: no module script in dist/index.html, so the main chunk was not measured.',
    ];
  const { modules, importers } = JSON.parse(
    readFileSync(join(root, 'dist', 'main-modules.json'), 'utf8'),
  );
  const baseline = JSON.parse(
    readFileSync(join(root, 'scripts', 'main-modules-baseline.json'), 'utf8'),
  );
  const problems = mainModuleProblems(modules, baseline, importers);
  const kb = statSync(join(root, 'dist', entry)).size / 1000;
  const { mainChunkKb, reason } = JSON.parse(
    readFileSync(join(root, 'scripts', 'chunk-baseline.json'), 'utf8'),
  );
  const prefix = `${String(mainChunkKb)} kB: `;
  if (
    typeof reason !== 'string' ||
    !reason.startsWith(prefix) ||
    reason.slice(prefix.length).trim() === ''
  ) {
    problems.push(
      `build-strict: scripts/chunk-baseline.json needs a "reason" that starts with "${String(mainChunkKb)} kB: " and says why the main chunk has this size.`,
    );
  }
  const limit = mainChunkKb + BUDGET_KB;
  if (kb > limit) {
    problems.push(
      [
        `build-strict: the main chunk ${entry} is ${kb.toFixed(2)} kB, over its budget of ${limit.toFixed(2)} kB`,
        `(baseline ${mainChunkKb} kB + ${BUDGET_KB} kB). Lazy-load what is not needed at start. Only when the`,
        `module check above is clean and the growth is wanted, set mainChunkKb in scripts/chunk-baseline.json to the`,
        `measured size (${kb.toFixed(2)}), not the measured size minus the budget, once per slice at slice end, in its own commit, and say why in its \`reason\`, for review.`,
      ].join('\n'),
    );
  }
  return problems;
}
