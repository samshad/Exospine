// PreToolUse hook (Bash, PowerShell): refuses a `tsc` run that type-checks nothing.
// The root tsconfig.json lists no files, only project references, so `tsc --noEmit`
// (or `-p .`) exits 0 without reading a file. `tsc -b` follows the references.
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const command = String(input.tool_input?.command ?? '');

// `tsc` as a command: at the start, after a separator, after `npx` / `npm exec`, or from `.bin`.
const TSC = /(^|[;&|(\n]\s*|\bnpx\s+|\bnpm\s+exec\s+(--\s+)?|[\\/]\.bin[\\/])tsc(\.cmd)?(?=\s|$|[;&|)])/g;
const BUILD = /(^|\s)(-b|--build)(?=\s|$)/;
const PROJECT = /(^|\s)(-p|--project)\s+("[^"]*"|'[^']*'|\S+)/;
const ROOT_CONFIGS = new Set(['.', './', '.\\', 'tsconfig.json', './tsconfig.json', '.\\tsconfig.json']);

/** True when one tsc segment (its arguments up to the next separator) checks no file. */
function checksNothing(args) {
  if (BUILD.test(args)) return false;
  const project = args.match(PROJECT);
  if (!project) return true;
  return ROOT_CONFIGS.has(project[3].replace(/^["']|["']$/g, ''));
}

const runs = [...command.matchAll(TSC)].map((m) =>
  command.slice(m.index + m[0].length).split(/;|&&|\|\||\||\n/)[0],
);

if (runs.some(checksNothing)) {
  process.stderr.write(
    'The root tsconfig.json lists no files, so this tsc checks nothing and passes. ' +
      'Run `npm run typecheck` (tsc -b), or name a project such as `-p tsconfig.app.json`.\n',
  );
  process.exit(2);
}
