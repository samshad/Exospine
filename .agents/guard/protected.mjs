// The protected workflow files: the one list, and the two questions about it.
import { posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathFrom } from './shell.mjs';

/** In lower case: on Windows `agents.md` is the same file. */
const PROTECTED_EXACT = new Set(
  [
    'AGENTS.md',
    'CLAUDE.md',
    'skills-lock.json',
    'docs/DELIVERY.md',
    'docs/release-checklist.md',
    'scripts/check-app-only.mjs',
    'scripts/check-app-only.test.mjs',
    'scripts/check-trailers.mjs',
    'scripts/check-trailers.test.mjs',
    'scripts/check-domain-contract-map.mjs',
    'scripts/contract-map-homes.mjs',
    'scripts/contract-map-shared.mjs',
    'scripts/contract-map-baseline.json',
    'scripts/contract-map.test.mjs',
    'scripts/worktree.ps1',
    '.git/exospine-boss-man.json',
  ].map((path) => path.toLowerCase()),
);
const PROTECTED_PREFIXES = ['.agents/', '.claude/', 'docs/agents/', '.git/hooks/'];
const PROTECTED_HOOK_TEST = /^scripts\/[^/]*-hook[^/]*\.test\.mjs$/;
const ANCHORS = [
  '/.agents/',
  '/.claude/',
  '/docs/agents/',
  '/docs/DELIVERY.md',
  '/docs/release-checklist.md',
  '/scripts/',
  '/AGENTS.md',
  '/CLAUDE.md',
  '/skills-lock.json',
  '/.git/',
].map((anchor) => anchor.toLowerCase());
/** Claude Code keeps an agent's own memory and plans there, outside the repository. */
const OWN_FILES = /\/\.claude\/(?:projects|plans)\//;
/** Scratch files, such as the draft of a proposal. */
const SCRATCH = /(?:^|\/)\.tmp\//;
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

export function isProtectedPath(rawPath) {
  const given = String(rawPath ?? '').replaceAll('\\', '/').replace(/\/\*+$/, '/');
  if (!given) return false;
  // A folder counts as well as what is in it, with or without a slash at the end.
  const norm = `${posix.normalize(given).toLowerCase().replace(/\/$/, '')}/`;
  if (OWN_FILES.test(norm) || SCRATCH.test(norm)) return false;
  // Strip any leading drive/repo prefix by checking both the full path and the part after known roots.
  const candidates = [norm];
  for (const anchor of ANCHORS) {
    const idx = norm.lastIndexOf(anchor);
    if (idx !== -1) candidates.push(norm.slice(idx + 1));
  }
  return candidates.some((p) => {
    const file = p.slice(0, -1);
    return (
      PROTECTED_EXACT.has(file) ||
      PROTECTED_PREFIXES.some((prefix) => p.startsWith(prefix)) ||
      PROTECTED_HOOK_TEST.test(file)
    );
  });
}

const PROTECTED_NAMES = [...PROTECTED_EXACT, ...PROTECTED_PREFIXES.map((prefix) => `${prefix}x`)];
const GLOB_PARTS = /\*\*\/?|\*|\?|[.+^${}()|[\]\\]/g;
const GLOB_MEANS = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' };

/** True for a pattern such as `docs/**` or `*.md` that takes in a protected file of this checkout. */
export function coversProtected(path, folder = ROOT) {
  if (!/[*?]/.test(path)) return false;
  const from = relative(ROOT, pathFrom(pathFrom(ROOT, folder), path)).replaceAll('\\', '/').toLowerCase();
  const pattern = from.replace(GLOB_PARTS, (part) => GLOB_MEANS[part] ?? `\\${part}`);
  const match = new RegExp(`^${pattern}$`);
  return PROTECTED_NAMES.some((name) => match.test(name));
}
