// The build code: a short commit hash naming the newest change to what users get.
import { spawnSync } from 'node:child_process';

/** The git pathspecs of what users get. Tests and dev helpers are out: work that users cannot see must not show them "A new version is ready". */
export const SHIPPED_PATHS: readonly string[] = [
  'index.html',
  'public',
  'src',
  'package.json',
  'package-lock.json',
  'vite.config.ts',
  'tsconfig.json',
  'tsconfig.app.json',
  ':(exclude,glob)**/__tests__/**',
  ':(exclude,glob)**/*.test.ts',
  ':(exclude,glob)**/*.test.tsx',
  ':(exclude)src/test',
  ':(exclude)src/db/testing',
  ':(exclude)src/db/dev',
];

const NOT_FOUND = 'dev';

// What git printed, or null when it is missing or failed.
function git(root: string, args: string[]): string | null {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return run.status === 0 ? run.stdout.trim() : null;
}

function findCode(root: string): string {
  // The oldest commit of a shallow clone looks as if it touched every file.
  if (git(root, ['rev-parse', '--is-shallow-repository']) !== 'false') return NOT_FOUND;
  const hash = git(root, [
    'log',
    '-1',
    '--first-parent',
    '--format=%H',
    'HEAD',
    '--',
    ...SHIPPED_PATHS,
  ]);
  // 40 characters for SHA-1, 64 for SHA-256.
  return hash !== null && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(hash)
    ? hash.slice(0, 8)
    : NOT_FOUND;
}

/** The build code of the repository at `root`, or `dev` when not wanted or not found. */
export function buildCode(root: string, wanted: boolean): string {
  if (!wanted) return NOT_FOUND;
  const code = findCode(root);
  // A GitHub warning, so it is seen on the run page.
  if (code === NOT_FOUND) console.log('::warning::Build code not found: the app shows "dev".');
  return code;
}
