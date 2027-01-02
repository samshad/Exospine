// The blind wall: a `test-writer` never sees the bodies of app code or their diffs, so that a test
// says what the spec says. It stops slips, not a program written to get around it.
// `rules.mjs` runs it; `.agents/contract.mjs` prints what the role may see of a file.
import { existsSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandsIn, gitCall, pathFrom } from './shell.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '');
const IN_WORKTREE = /(?:^|\/)\.worktrees\/[^/]+(?:\/(.*))?$/i;
/** Tests, their helpers and the tables of the database: a test writer reads these whole. */
const OPEN = /(?:^|\/)(?:__tests__|testing)(?:\/|$)|\.test\.[^/]*$|^src\/test(?:\/|$)|^src\/db\/schema\/\d/;
const OPEN_GLOB = /__tests__|\.test\.|\.(?:md|json|ya?ml)$/;

/** The path inside its checkout (`src/a.ts`), or null for one outside the project. */
function inProject(path, folder) {
  const full = posix.normalize(pathFrom(folder, path)).replace(/\/$/, '');
  const worktree = full.match(IN_WORKTREE);
  if (worktree) return worktree[1] ?? '';
  if (full.toLowerCase() === ROOT.toLowerCase()) return '';
  if (full.toLowerCase().startsWith(`${ROOT.toLowerCase()}/`)) return full.slice(ROOT.length + 1);
  // A variable nobody can look up stands for a checkout, as in `$W/src/a.ts`.
  const relative = full.replace(/^\$(?:env:)?\{?\w+\}?(?:\/|$)/i, '');
  return /^(?:[a-z]:|\/|~)/i.test(relative) ? null : relative;
}

const isApp = (path, folder) => {
  const inside = inProject(path, folder);
  return inside !== null && /^src(?:\/|$)/.test(inside) && !OPEN.test(inside);
};
/** App code, or a folder with app code in it. */
const holdsApp = (path, folder) => isApp(path, folder) || /^(?:\.|\*|\.worktrees(?:\/\*)?)?$/.test(inProject(path, folder) ?? 'outside');
const isOpen = (path, folder) => OPEN.test(inProject(path, folder) ?? '');

/** Long options whose next word is their value. */
const LONG_VALUE = new Set(
  ('after-context before-context context max-count regexp file include exclude exclude-dir glob iglob type type-not ' +
    'lines bytes line-range expression field-separator delimiter fields').split(' '),
);
/** PowerShell options that take no value. */
const SWITCH = /^(?:raw|wait|force|recurse|list|quiet|simplematch|casesensitive|notmatch|allmatches|noemphasis)$/;

/** `{ rest, flags, options }`: plain words, switches, and `[name, value]` pairs. */
function parse(args, short, cmdlet) {
  const found = { rest: [], flags: [], options: [] };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--') {
      found.rest.push(...args.slice(i + 1));
      break;
    }
    const [, name, value] = arg.match(cmdlet ? /^-([a-z]+)(?::(.+))?$/i : /^--([\w-]+)(?:=(.*))?$/s) ?? [];
    if (name) {
      const key = cmdlet ? name.toLowerCase() : name;
      if (value !== undefined) found.options.push([key, value]);
      else if (cmdlet ? !SWITCH.test(key) : LONG_VALUE.has(key)) found.options.push([key, args[(i += 1)] ?? '']);
      else found.flags.push(key);
    } else if (!/^-./.test(arg)) {
      found.rest.push(arg);
    } else {
      for (let at = 1; at < arg.length; at += 1) {
        if (!short.includes(arg[at])) found.flags.push(arg[at]);
        else {
          found.options.push([arg[at], arg.slice(at + 1) || (args[(i += 1)] ?? '')]);
          break;
        }
      }
    }
  }
  if (cmdlet) found.rest.push(...valuesOf(found, /^(?:path|literalpath)$/));
  return found;
}
const valuesOf = ({ options }, name) => options.filter(([key]) => name.test(key)).map(([, value]) => value);
const has = ({ flags, options }, name) => flags.some((flag) => name.test(flag)) || options.some(([key]) => name.test(key));

/** Programs that print a file, each with its short options that take a value. */
const PRINTS = {
  cat: '', tac: '', nl: 'bdfhilnpsvw', head: 'nc', tail: 'ncs', less: '', more: 'n', bat: 'rlH', sed: 'ef', awk: 'Fvf', gawk: 'Fvf',
  cut: 'bcdf', sort: 'kot', diff: 'U', strings: 'n', xxd: 'ls', od: 'AjNt', type: '', 'get-content': '', gc: '',
};
const HAS_SCRIPT = /^(?:sed|g?awk)$/;
const SEARCHES = { grep: 'ABCmefdD', egrep: 'ABCmefdD', fgrep: 'ABCmefdD', rg: 'ABCgtTmefMjrEd', 'select-string': '', sls: '' };
const CMDLET = /^(?:get-content|gc|select-string|sls)$/;
const LISTS_FILES = /^(?:get-childitem|gci|dir|ls)$/;

/** True when every branch of the pattern stands on `^export`, so that only such lines are printed. */
function onlyExports(pattern) {
  let flat = pattern;
  for (let before = ''; before !== flat; ) {
    before = flat;
    flat = flat.replace(/\\?\((?:[^()\\]|\\[^()])*\\?\)/g, '');
  }
  return flat.split(/\\?\|/).every((branch) => /^\^export\b/.test(branch));
}

/** The paths whose lines a search prints, or [] when it prints none or only the `export` lines. */
function searched(name, args, isRecursive) {
  const found = parse(args, SEARCHES[name], CMDLET.test(name));
  const patterns = valuesOf(found, /^(?:e|regexp|pattern)$/);
  if (!patterns.length && !has(found, /^(?:f|file|files)$/)) patterns.push(found.rest.shift() ?? '');
  if (has(found, name === 'rg' ? /^(?:l|c|q)$/ : /^[lLcq]$/)) return [];
  if (has(found, /^(?:files|files-with(?:out)?-match(?:es)?|count(?:-matches)?|quiet|silent|list)$/)) return [];
  const printsMore = has(found, /^(?:[ABCfvzU\d]|file|(?:.*-)?context|invert-match|null-data|multiline|passthru|notmatch)$/);
  if (patterns.length && patterns.every(onlyExports) && !printsMore) return [];
  const globs = valuesOf(found, /^(?:g|i?glob|include)$/).filter((glob) => !glob.startsWith('!'));
  if (globs.length && globs.every((glob) => OPEN_GLOB.test(glob))) return [];
  return found.rest.length || !(isRecursive || has(found, /^(?:r|R|recursive|dereference-recursive)$/)) ? found.rest : ['.'];
}

const SHOWS_PATCH = /^(?:-p|-u|--patch.*|-U\d*|--unified.*|-L.*)$/;
const SHOWS_NO_PATCH = /^(?:-s|--no-patch|--stat.*|--shortstat|--numstat|--dirstat.*|--summary|--name-only|--name-status|--quiet)$/;

function gitPrints({ verb, args, folder }) {
  const cut = args.includes('--') ? args.indexOf('--') : args.length;
  const words = args.slice(0, cut).filter((arg) => !/^-/.test(arg));
  const isPath = (word) => isApp(word, folder) || isOpen(word, folder) || existsSync(pathFrom(folder, word));
  const paths = [...args.slice(cut + 1).filter((path) => !path.startsWith(':')), ...words.filter(isPath)];
  if (verb === 'grep') {
    const at = searched('grep', args.slice(0, cut), true).filter((word) => word === '.' || isPath(word));
    if (!searched('grep', args, true).length) return false;
    const limits = [...args.slice(cut + 1), ...at.filter((word) => word !== '.')];
    return limits.length ? limits.some((path) => holdsApp(path, folder)) : holdsApp('.', folder);
  }
  // `<commit>:<path>` and `-L 1,20:<path>`: the path counts from the top of the checkout.
  const inCommit = args.slice(0, cut).flatMap((arg) => arg.match(/^[^:]+:(.+)$/)?.[1] ?? []);
  const inCommitApp = inCommit.some((path) => isApp(path, path.startsWith('.') ? folder : undefined));
  if (verb === 'cat-file') return inCommitApp;
  if (/^(?:blame|annotate)$/.test(verb)) return paths.some((path) => isApp(path, folder));
  const asksPatch = args.slice(0, cut).some((arg) => SHOWS_PATCH.test(arg));
  if (!asksPatch && (!/^(?:show|diff)$/.test(verb) || args.some((arg) => SHOWS_NO_PATCH.test(arg)))) return false;
  if (!/^(?:show|diff|log|whatchanged)$/.test(verb)) return false;
  if (inCommitApp) return true;
  const commits = words.filter((word) => !isPath(word) && !word.includes(':'));
  // Without a commit it is the writer's own open work, which holds tests only.
  const isOwnWork = verb === 'diff' && commits.every((commit) => commit === 'HEAD');
  if (paths.length) return paths.some((path) => (isOwnWork ? isApp : holdsApp)(path, folder));
  return !isOwnWork && !(inCommit.length && !commits.length);
}

/** Every `f=src/a.ts` or `$f = 'src/a.ts'` in the call. */
function variablesIn(commands) {
  const values = new Map();
  for (const { words } of commands) {
    if (/^\$\w+$/.test(words[0] ?? '') && words[1] === '=') values.set(words[0].slice(1), words[2] ?? '');
    for (const word of words) {
      const [, name, value] = word.match(/^\$?(\w+)=(.+)$/s) ?? [];
      if (name) values.set(name, value);
    }
  }
  return values;
}

function shellPrints(call) {
  const commands = commandsIn(call.command, call);
  const values = variablesIn(commands);
  const filled = (text) => text?.replace(/\$\{?(\w+)\}?/g, (whole, name) => values.get(name) ?? whole);
  const namesApp = ({ args, folder }) => args.some((arg) => holdsApp(filled(arg), filled(folder))) && !args.some((arg) => OPEN_GLOB.test(arg));

  const prints = ({ name, args: given, folder: at, xargs, piped }) => {
    const folder = filled(at);
    const args = given.map(filled);
    if (name === 'spannercg') return /^(?:explore|node)$/.test(args.find((arg) => !/^-/.test(arg)) ?? '');
    const git = gitCall({ name, args, folder });
    if (git) return gitPrints(git);
    if (name === 'find') {
      const exec = args.findIndex((arg) => /^-(?:exec|execdir|ok)$/.test(arg));
      if (exec < 0 || args.some((arg) => OPEN_GLOB.test(arg))) return false;
      const from = args.slice(0, args.findIndex((arg) => /^-/.test(arg)));
      return prints({ name: args[exec + 1] ?? '', args: [...args.slice(exec + 2), ...(from.length ? from : ['.'])], folder });
    }
    let paths;
    const isCmdlet = CMDLET.test(name) || (call.powershell && /^(?:cat|type)$/.test(name));
    if (Object.hasOwn(SEARCHES, name)) {
      paths = searched(name, args, name === 'rg' && !piped && !xargs);
      // An empty answer may mean "prints nothing": look again at what comes in only when it does print.
      if (!paths.length && !searched(name, [...args, 'x'], false).length) return false;
    } else if (Object.hasOwn(PRINTS, name)) {
      const found = parse(args, PRINTS[name], isCmdlet);
      if (HAS_SCRIPT.test(name) && !has(found, /^(?:e|f|expression|file)$/)) found.rest.shift();
      paths = found.rest;
    } else return false;
    if (paths.some((path) => holdsApp(path, folder) && (isApp(path, folder) || Object.hasOwn(SEARCHES, name)))) return true;
    // The files come from another command: `... | xargs cat`, `for f in ...; do cat $f`, `gci | gc`.
    if (xargs || paths.some((path) => /^\$\{?\w+\}?$/.test(path))) return commands.some(namesApp);
    return isCmdlet && Boolean(piped) && !paths.length && commands.some((command) => LISTS_FILES.test(command.name) && namesApp(command));
  };
  return commands.some(prints);
}

/** A tool that reads or searches, in the shape `hook.mjs` gives it. */
function toolPrints({ read, folder }) {
  if (read.isGraph) return true;
  if (!read.isSearch) return isApp(read.path, folder);
  if (!read.printsLines || (read.glob && OPEN_GLOB.test(read.glob))) return false;
  return !(onlyExports(read.pattern) && !read.printsMore) && holdsApp(read.path || '.', folder);
}

export function blindWall(call) {
  const prints = call.kind === 'read' ? toolPrints(call) : call.kind === 'shell' && shellPrints(call);
  if (!prints || call.briefedAs() !== 'test-writer') return null;
  return (
    'Blind Wall: a test-writer never sees the bodies of app code in `src/`, nor their diffs. ' +
    `For the exported types and signatures of a file run \`node "${ROOT}/.agents/contract.mjs" <file>\`; ` +
    "to find a file use `grep -l` or `grep '^export'`. Open to you: test files, test helpers, the tables in `src/db/schema/`, `docs/`. " +
    "For your own commits use `--stat` or add `-- '*.test.ts*'`. If that is not enough, stop and ask your Lead."
  );
}
