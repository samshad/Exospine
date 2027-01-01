// Notices when a protected workflow file changed while a shell command ran. The guard reads commands, so
// it cannot see what a script file or a patch does; this looks at the files themselves.
// Before the command the guard calls `remember`, after it the notices hook calls `changesSince`.
// It only reports, for another session may have made the change at the same moment.
import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isProtectedPath } from './protected.mjs';

export const ROOT = process.env.CLAUDE_PROJECT_DIR ?? fileURLToPath(new URL('../..', import.meta.url));
/** Claude Code writes files of its own straight into `.claude/`, so only these parts of it count. */
const WHOLE = ['.agents', '.claude/hooks', '.git/hooks', 'docs/agents'];
const SINGLE = ['.', '.claude', 'docs', 'scripts'];
const OWN_SETTINGS = /^\.claude\/(?!settings\.json$)/;

function filesIn(folder, recursive) {
  try {
    return readdirSync(join(ROOT, folder), { recursive, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(join(ROOT, '/').length).replaceAll('\\', '/'));
  } catch {
    return [];
  }
}

/** Every protected file with a mark that changes when it is written. */
function marks() {
  const single = SINGLE.flatMap((folder) => filesIn(folder, false)).filter((path) => isProtectedPath(path) && !OWN_SETTINGS.test(path));
  return Object.fromEntries(
    [...WHOLE.flatMap((folder) => filesIn(folder, true)), ...single].map((path) => {
      const { mtimeMs, size } = statSync(join(ROOT, path));
      return [path, `${mtimeMs}:${size}`];
    }),
  );
}

const FOLDER = join(ROOT, '.tmp', 'workflow-watch');
const LOG = join(FOLDER, 'changes.log');
const DAY_MS = 24 * 60 * 60 * 1000;
/** Removes what sessions of other days left in a folder of notes. */
export function sweep(folder) {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (Date.now() - statSync(path).mtimeMs > DAY_MS) rmSync(path, { recursive: true, force: true });
  }
}

const fileOf = (session) => join(FOLDER, `${String(session).replace(/[^\w-]/g, '_')}.json`);

export function remember(session) {
  if (!session) return;
  mkdirSync(FOLDER, { recursive: true });
  sweep(FOLDER);
  writeFileSync(fileOf(session), JSON.stringify(marks()));
}

/** The protected files that changed since `remember`. `again` keeps watching, for commands side by side. */
export function changesSince(session, again) {
  let before;
  try {
    before = JSON.parse(readFileSync(fileOf(session), 'utf8'));
  } catch {
    return []; // No shell command since the last look.
  }
  const now = marks();
  if (again) writeFileSync(fileOf(session), JSON.stringify(now));
  else rmSync(fileOf(session), { force: true });
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((path) => before[path] !== now[path]);
}

/** For Boss Man, whose notices hook takes the lines out. */
export function report(session, role, paths) {
  appendFileSync(LOG, `${new Date().toISOString()} ${role} ${session}: ${paths.join(', ')}\n`);
}

export function takeReports() {
  try {
    const lines = readFileSync(LOG, 'utf8').split('\n').filter(Boolean);
    rmSync(LOG, { force: true });
    return lines;
  } catch {
    return [];
  }
}
