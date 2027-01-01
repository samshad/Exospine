// Reads a Bash or PowerShell text into its single commands. The one place that knows shell syntax;
// the rules ask it what runs, and never search the raw text.
//   { name, args, writes, input, words, folder, piped, xargs }
// `name` is the program without path, extension or wrapper (`env`, `npx`, `timeout 5`, `Start-Process`),
// `writes` the targets of `>`, `input` the body of a heredoc, `folder` the folder after every `cd`.
import { isAbsolute } from 'node:path';

const HEREDOC = /^<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1/;
const NESTED = /\$\(((?:[^()]|\([^()]*\))*)\)/g;
const BACKTICKS = /`([^`]+)`/g;
/** Redirect targets that keep nothing. */
const NOWHERE = /^(?:\$null|NUL|\/dev\/(?:null|std\w+|tty))$/i;
const BASH_ESCAPES = /[\s"'\\;&|()$`<>{}#]/;

/** Commands as plain words, in order, those nested in double quotes included. */
function split(text, powershell) {
  const commands = [];
  const heredocs = [];
  let command = { words: [], writes: [], input: '' };
  let word = null;
  let redirect = false;
  let depth = 0;
  const add = (part) => (word = (word ?? '') + part);
  const endWord = () => {
    if (word === null) return;
    if (!redirect) command.words.push(word);
    else if (!NOWHERE.test(word)) command.writes.push(word);
    redirect = false;
    word = null;
  };
  const endCommand = () => {
    endWord();
    redirect = false;
    if (command.words.length || command.writes.length) commands.push({ ...command, depth });
    command = { words: [], writes: [], input: '' };
  };
  const nested = (part) => {
    for (const [, inner] of part.matchAll(NESTED)) commands.push(...split(inner, powershell));
    if (powershell) return;
    for (const [, inner] of part.matchAll(BACKTICKS)) commands.push(...split(inner, powershell));
  };

  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    const next = text[i + 1];
    const continued = text.slice(i).match(/^[\\`]\r?\n/);
    if (continued) {
      endWord();
      i += continued[0].length - 1;
    } else if (c === '@' && /^@["']\r?\n/.test(text.slice(i, i + 4))) {
      const end = text.indexOf(`\n${next}@`, i);
      add(text.slice(text.indexOf('\n', i) + 1, end < 0 ? undefined : end));
      i = end < 0 ? text.length : end + 2;
    } else if (c === "'") {
      const end = text.indexOf("'", i + 1);
      add(text.slice(i + 1, end < 0 ? undefined : end));
      i = end < 0 ? text.length : end;
    } else if (c === '"') {
      const escape = powershell ? '`' : '\\';
      let part = '';
      for (i += 1; i < text.length && text[i] !== '"'; i += 1) {
        if (text[i] !== escape) part += text[i];
        else if (/["\\$`]/.test(text[i + 1] ?? '')) part += text[(i += 1)] === '"' ? '"' : '';
        else part += powershell && text[i + 1] === 'n' ? ((i += 1), '\n') : text[i];
      }
      nested(part);
      add(part);
    } else if (c === (powershell ? '`' : '\\') && BASH_ESCAPES.test(next ?? '')) {
      add(next);
      i += 1;
    } else if (c === '#' && word === null) {
      const end = text.indexOf('\n', i);
      i = (end < 0 ? text.length : end) - 1;
    } else if (c === '\n') {
      endCommand();
      for (const mark of heredocs.splice(0)) {
        const end = text.slice(i).search(new RegExp(`\\n\\s*${mark}\\s*(?:\\n|$)`));
        const body = text.slice(i + 1, end < 0 ? undefined : i + end);
        if (commands.length) commands.at(-1).input += body;
        i = end < 0 ? text.length : text.indexOf(mark, i + end) + mark.length - 1;
      }
    } else if (/\s/.test(c)) {
      endWord();
    } else if (c === '&' && next === '>') {
      endWord();
    } else if (';&|()'.includes(c) || (c === '`' && !powershell)) {
      endCommand();
      if (c === '(') depth += 1;
      if (c === ')') depth = Math.max(0, depth - 1);
      if (c === '|' && next === '|') i += 1;
      else if (c === '|') command.piped = true;
    } else if (word === null && ((c === '{' && next !== '}') || c === '}')) {
      endCommand();
    } else if (c === '>') {
      if (/^(?:\d|\*)$/.test(word ?? '')) word = null;
      endWord();
      if (next === '>' || next === '|') i += 1;
      if (/^&\d/.test(text.slice(i + 1))) i += 2;
      else redirect = true;
    } else if (c === '<') {
      const heredoc = text.slice(i).match(HEREDOC);
      endWord();
      if (heredoc) heredocs.push(heredoc[2]);
      if (heredoc) i += heredoc[0].length - 1;
    } else {
      add(c);
    }
  }
  endCommand();
  return commands;
}

const KEYWORDS = new Set(['then', 'do', 'else', 'elif', 'if', 'while', 'until', '!', '.']);
const WRAPPERS = new Set(['time', 'sudo', 'env', 'nohup', 'command', 'exec', 'npx', 'bunx', 'nice', 'timeout', 'xargs']);
/** Wrapper options that take a value: `env -u X`, `nice -n 5`. */
const WRAPPER_VALUE = /^(?:-u|-n|-I|-p|--package)$/;
const START_PROCESS = new Set(['start-process', 'saps', 'start']);
const START_PROCESS_FLAG = /^-(?:FilePath|ArgumentList|Args|NoNewWindow|Wait|PassThru)$/i;
const START_PROCESS_VALUE = /^-(?:WindowStyle|WorkingDirectory|Verb|RedirectStandard\w+|Credential)$/i;

const plainName = (word) =>
  (word ?? '')
    .replace(/^.*[\\/]/, '')
    .replace(/@[\w.-]+$/, '')
    .replace(/\.(?:exe|cmd|bat|ps1)$/i, '')
    .toLowerCase();

/** The words from the real program on, and whether `xargs` adds more arguments to it. */
function unwrap(all) {
  let words = [...all];
  let xargs = false;
  for (;;) {
    const first = words[0] ?? '';
    const name = plainName(first);
    const assigned = first.match(/^\$[\w:]+=(.+)$/s);
    if (assigned) words[0] = assigned[1];
    else if (/^\$[\w:]+$/.test(first) && words[1] === '=') words = words.slice(2);
    else if (words.length > 1 && (KEYWORDS.has(first) || /^\w+=/.test(first))) words.shift();
    else if (words.length > 1 && START_PROCESS.has(name)) {
      words = words
        .slice(1)
        .filter((word, i, rest) => !START_PROCESS_VALUE.test(word) && !START_PROCESS_VALUE.test(rest[i - 1] ?? ''))
        .filter((word) => !START_PROCESS_FLAG.test(word));
    } else if (words.length > 2 && name === 'npm' && /^(?:exec|x)$/.test(words[1])) {
      words = words.slice(2).filter((word) => word !== '--');
    } else if (words.length > 1 && WRAPPERS.has(name)) {
      xargs ||= name === 'xargs';
      words.shift();
      while (words.length > 1 && /^(?:-|\d+[smh]?$|\{\}$)/.test(words[0])) {
        if (WRAPPER_VALUE.test(words.shift()) && words.length > 1) words.shift();
      }
    } else return { words, xargs };
  }
}

const RUNS_TEXT = { bash: /^-\w*c$/, sh: /^-\w*c$/, zsh: /^-\w*c$/, pwsh: /^-c/i, powershell: /^-c/i, cmd: /^\/{1,2}[ck]$/i };
const RUNS_ALL = new Set(['eval', 'iex', 'invoke-expression']);

/** The text a shell gets to run, as in `bash -c "..."`, or ''. */
function innerText(name, args) {
  if (RUNS_ALL.has(name)) return args.join(' ');
  const at = RUNS_TEXT[name] ? args.findIndex((arg) => RUNS_TEXT[name].test(arg)) : -1;
  if (at < 0) return '';
  if (/^(?:ba|z)?sh$/.test(name)) return args[at + 1] ?? '';
  // `Start-Process pwsh -ArgumentList "-Command x"` gives the option and its text as one word.
  return [args[at].replace(/^\S+\s*/, ''), ...args.slice(at + 1)].join(' ');
}

/** A path as Node reads it on this machine, also from Git Bash (`/e/x`), seen from `folder`. */
export function pathFrom(folder, path) {
  const native = path.replace(/^\/([a-z])(?=\/|$)/i, '$1:').replaceAll('\\', '/');
  return !folder || isAbsolute(native) || /^(?:\$|~)/.test(native) ? native : `${folder}/${native}`;
}

export const CHANGES_FOLDER = new Set(['cd', 'chdir', 'pushd', 'set-location', 'push-location', 'sl']);
const GOES_BACK = new Set(['popd', 'pop-location']);

export function commandsIn(text, { folder, powershell = false } = {}) {
  let here = folder;
  let before = folder;
  /** The folder outside each open bracket: a `cd` inside ends with it. */
  const outside = [];
  return split(text, powershell).flatMap((command) => {
    while (outside.length < command.depth) outside.push(here);
    while (outside.length > command.depth) here = outside.pop();
    const { words, xargs } = unwrap(command.words);
    const name = plainName(words[0]);
    const args = words.slice(1);
    const found = { ...command, name, args, folder: here, xargs };
    if (CHANGES_FOLDER.has(name)) {
      const to = args.find((arg) => !/^-/.test(arg));
      before = here;
      if (to) here = pathFrom(here, to);
    } else if (GOES_BACK.has(name)) {
      here = before;
    }
    const inner = innerText(name, args);
    return inner ? [found, ...commandsIn(inner, { folder: here, powershell })] : [found];
  });
}

/** The value of `--name value` or `--name=value`. */
export function option(args, name) {
  const joined = args.find((arg) => arg.startsWith(`--${name}=`));
  if (joined) return joined.slice(name.length + 3);
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : (args[at + 1] ?? '');
}

const ORCA = new Set(['orca', 'orca-dev', 'orca-ide']);

/** `orca [global options] <group> <verb> ...`, or null for another program. */
export function orcaCall({ name, args }) {
  if (!ORCA.has(name)) return null;
  let at = 0;
  while (args[at]?.startsWith('--')) at += args[at].includes('=') || args[at] === '--json' ? 1 : 2;
  return { group: args[at] ?? '', verb: args[at + 1] ?? '', args: args.slice(at + 2) };
}

/** `git [-C folder] [-c x] <verb> ...`, or null for another program. */
export function gitCall({ name, args, folder }) {
  if (name !== 'git') return null;
  let at = 0;
  let here = folder;
  while (args[at]?.startsWith('-')) {
    if (args[at] === '-C') here = pathFrom(here, args[at + 1] ?? '');
    at += /^(?:-C|-c|--git-dir|--work-tree)$/.test(args[at]) ? 2 : 1;
  }
  return { verb: args[at] ?? '', args: args.slice(at + 1), folder: here };
}
