// Which paths does a shell command write, move or delete? Which of them are protected is for `rules.mjs`.
// It cannot see what a script file does: `watch.mjs` and the Git check are the nets for that.
import { readFileSync } from 'node:fs';
import { commandsIn, gitCall, pathFrom } from './shell.mjs';

const words = (text) => new Set(text.split(' '));
const WRITES_ALL = words(
  'rm del erase rd rmdir ri unlink truncate tee touch mkdir md mv move mi ren rni ln patch ' +
    'remove-item clear-content clc rename-item move-item',
);
/** PowerShell writers with one target; their other values are text. */
const WRITES_FIRST = words('set-content sc add-content ac out-file tee-object new-item ni');
const TARGET_FLAG = /^-(?:Path|LiteralPath|FilePath)$/i;
/** PowerShell options whose value is no path. */
const VALUE_FLAG = /^-(?:ErrorAction|EA|Encoding|Filter|ItemType|Width)$/i;
/** These change all that is inside a folder too. */
const WHOLE_FOLDER = words('rm del erase rd rmdir ri mv move mi remove-item move-item rename-item ren rni git prettier eslint find');
const DOWNLOAD_TARGET = { curl: /^(?:-o|--output)$/, wget: /^(?:-O|--output-document)$/, iwr: /^-OutFile$/i, 'invoke-webrequest': /^-OutFile$/i };
const WRITES_LAST = words('cp copy cpi copy-item rsync');
const GIT_WRITES = words('checkout restore rm mv clean');
const IN_PLACE = /^(?:-[a-zA-Z]*i|--in-place)/;
const ON_FLAG = { sed: IN_PLACE, perl: IN_PLACE, ruby: IN_PLACE, prettier: /^(?:--write|-w)$/, eslint: /^--fix$/ };
const VARIABLE = /^\$\{?([\w:]+)\}?(?:\.\w+)*$|^\{\}$/;

/** A call in program code that writes a file, such as `node -e "fs.writeFileSync('x', '')"`. */
const CODE_WRITES =
  /writeFile|appendFile|rmSync|unlink|renameSync|copyFile|cpSync|createWriteStream|WriteAll\w+|write_text|open\([^)]*['"][wa]/;
const RUNS_CODE = /^(?:node|deno|bun|tsx|python[\d.]*|py|perl|ruby)$/;
/** They print or search text, so code in their words is never run. */
const ONLY_TEXT = words('grep rg findstr select-string sls echo printf cat git gh orca');
const LITERAL = /(['"`])([^'"`\n]+)\1/g;

/** `-x`, `xzf` or `--extract`; never `--exclude`. */
const UNPACKS = /^(?:-?[a-z]*x[a-z]*|--extract)$/;
const valueAfter = (args, flag) => args[args.findIndex((arg) => flag.test(arg)) + 1];

/** The folder an archive is unpacked into, or null. */
function unpackedInto({ name, args }) {
  if (name === 'tar') return UNPACKS.test(args[0] ?? '') ? (args.some((arg) => arg === '-C') ? valueAfter(args, /^-C$/) : '.') : null;
  if (name === 'unzip') return args.some((arg) => /^-[ltpv]/.test(arg)) ? null : args.includes('-d') ? valueAfter(args, /^-d$/) : '.';
  if (name === 'expand-archive') return args.some((arg) => /^-DestinationPath$/i.test(arg)) ? valueAfter(args, /^-DestinationPath$/i) : '.';
  return null;
}

/** The files a patch file changes; none when it is not there yet. */
function patchedBy(file) {
  try {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    return lines.flatMap((line) => line.match(/^(?:\+\+\+|---) [ab]\/([^\t]+)/)?.[1] ?? line.match(/^rename (?:from|to) (.+)/)?.[1] ?? []);
  } catch {
    return [];
  }
}

const plain = (args) => args.filter((arg, i) => !/^-/.test(arg) && !VALUE_FLAG.test(args[i - 1] ?? ''));
const baseName = (path) => path.replace(/^.*[\\/]/, '');

/** The arguments this command writes, or null when it writes none. */
function written({ name, args }) {
  if (WRITES_ALL.has(name)) return plain(args);
  if (WRITES_FIRST.has(name)) {
    const at = args.findIndex((arg) => TARGET_FLAG.test(arg));
    return at < 0 ? plain(args).slice(0, 1) : [args[at + 1] ?? ''];
  }
  if (DOWNLOAD_TARGET[name]) return args.filter((_, i) => DOWNLOAD_TARGET[name].test(args[i - 1] ?? ''));
  if (name === 'dd') return args.filter((arg) => /^of=/.test(arg)).map((arg) => arg.slice(3));
  if (name === 'find') {
    const runs = args[args.findIndex((arg) => /^-exec(?:dir)?$/.test(arg)) + 1] ?? '';
    return args.includes('-delete') || WRITES_ALL.has(runs) || ON_FLAG[runs] ? plain(args) : null;
  }
  if (WRITES_LAST.has(name)) {
    const at = args.findIndex((arg) => /^(?:-Destination|-t)$/i.test(arg));
    const all = plain(args);
    const to = at < 0 ? (all.at(-1) ?? '') : (args[at + 1] ?? '');
    // The target can be a folder: then the copies keep their names.
    return [to, ...all.filter((path) => path !== to).map((path) => `${to}/${baseName(path)}`)];
  }
  // These scripts of `package.json` rewrite every file in their folder.
  if (name === 'npm' && args.some((arg) => /^(?:format|lint:fix)$/.test(arg))) {
    const folder = args.includes('--prefix') ? valueAfter(args, /^--prefix$/) : '.';
    return [folder, `${folder}/**`];
  }
  if (/^g?awk$/.test(name)) return args.includes('inplace') ? plain(args) : null;
  const folder = unpackedInto({ name, args });
  if (folder !== null) return [folder, `${folder}/**`];
  return args.some((arg) => ON_FLAG[name]?.test(arg)) ? plain(args) : null;
}

function gitWrites(git) {
  if (/^(?:apply|am)$/.test(git.verb)) {
    return git.args.some((arg) => /^--(?:check|stat|numstat|summary)$/.test(arg)) ? [] : plain(git.args).flatMap((file) => patchedBy(pathFrom(git.folder, file)));
  }
  if (git.verb === 'reset') return git.args.includes('--hard') ? ['.'] : [];
  if (!GIT_WRITES.has(git.verb) || (git.verb === 'checkout' && git.args.some((arg) => /^-[bB]$/.test(arg)))) return [];
  const onlyIndex = git.verb === 'restore' && git.args.includes('--staged') && !git.args.includes('--worktree');
  return onlyIndex ? [] : plain(git.args);
}

/** What came down the pipe to this command: the words of the few commands before it. */
const pipedWords = (commands, at) => commands.slice(Math.max(0, at - 3), at).flatMap(({ words }) => words);

/** The words a variable target can stand for: where it is assigned, or the list of its loop. */
function valuesOf(path, commands, at) {
  const match = path.match(VARIABLE);
  if (!match) return [];
  const name = match[1] ?? '_';
  if (name === '_') return pipedWords(commands, at);
  const sets = (word) => word === name || word === `$${name}` || word.replace(/^\$/, '').startsWith(`${name}=`);
  return commands
    .filter((command, i) => i !== at && command.words.slice(0, 2).some(sets))
    .flatMap(({ words }) => words.map((word) => word.replace(/^\$?[\w:]+=/, '')));
}

/** True for program code that writes files, run by an interpreter or given as a script. */
const runsWritingCode = ({ name, words: all, input }) =>
  !ONLY_TEXT.has(name) && CODE_WRITES.test(RUNS_CODE.test(name) ? `${all.join(' ')} ${input}` : all.slice(0, 3).join(' '));

/** The paths, seen from the folder the command runs in. `x/**` stands for all that is inside `x`. */
export function writesIn(text, { folder, powershell } = {}) {
  const commands = commandsIn(text, { folder, powershell });
  const found = commands.flatMap((command, at) => {
    const git = gitCall(command);
    const inside = (path) => (WHOLE_FOLDER.has(command.name) ? [path, `${path}/**`] : [path]);
    if (git) return [...command.writes, ...gitWrites(git).flatMap(inside)].map((path) => pathFrom(git.folder, path));
    const args = written(command);
    const paths = [...command.writes, ...(args ?? []).flatMap(inside)];
    const namesNone = command.piped && !plain(command.args).length;
    const fromPipe = args && (command.xargs || namesNone) ? pipedWords(commands, at) : [];
    return [...paths, ...paths.flatMap((path) => valuesOf(path, commands, at)), ...fromPipe].map((path) => pathFrom(command.folder, path));
  });
  if (commands.some(runsWritingCode)) found.push(...[...text.matchAll(LITERAL)].map(([, , literal]) => literal));
  return found;
}
