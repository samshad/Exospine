// Which agents does a shell command start, and as what? Used by the chain of command in `rules.mjs`.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { briefedName, roleNamed } from './session.mjs';
import { commandsIn, option, orcaCall, pathFrom } from './shell.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const AGENTS = new Set(['claude', 'claude-code', 'agy']);
const ONLY_ASKS = new Set(['-h', '-v', 'mcp', 'plugin', 'plugins', 'config', 'doctor', 'update', 'auth', 'models']);
const ONLY_SHOWS = new Set(['--help', '--version', '--dry-run']);
const BRIEFED = new Set(['worker-start', 'task-create', 'dispatch']);

function readBrief(path, folder) {
  for (const base of [folder ?? ROOT, ROOT]) {
    try {
      return readFileSync(resolve(ROOT, pathFrom(base, path)), 'utf8');
    } catch {
      // Not there: try the project folder.
    }
  }
  return '';
}

/** Where an Orca command puts the agent: a worktree it names, or the folder it runs in. */
function placeOf(args, folder) {
  const named = option(args, 'worktree');
  return named === undefined || /^(?:current|active)$/.test(named) ? folder : named;
}

/** `launches` is false for a brief that is only written down. */
function briefStart(verb, args, folder) {
  const launches = verb !== 'task-create';
  const file = option(args, 'spec-file');
  const brief = file === undefined ? option(args, 'spec') : readBrief(file, folder);
  // `--task`, `--retry-of` and `dispatch` use a brief that was checked when its task was made.
  if (brief !== undefined) return { prompted: true, launches, role: roleNamed(briefedName(brief)) };
  const isChecked = ['task', 'retry-of', 'to'].some((name) => option(args, name) !== undefined);
  return { prompted: true, launches, role: isChecked ? 'checked' : null };
}

/** A prompt that is one of the two commands, as a tool reads it: only at the very start. */
const ORCHESTRATOR = /^[\s"']*\/{1,2}(?:sub)?bossman(?![\w/-]|\.\w)/i;
const SUB_BOSS_MAN = /^[\s"']*\/{1,2}subbossman(?![\w/-]|\.\w)/i;
const CAP_LIFT = /^[\s"']*\/{1,2}ignore-context-rule(?![\w/-]|\.\w)/i;
const withoutFlag = (arg) => arg.replace(/^--[\w-]+=/, '');

function promptStart(args, input = '') {
  const texts = [...args.map(withoutFlag), input];
  // `/bossman` and `/subbossman` belong to the Start Lock, which has decided before.
  const role = texts.some((text) => ORCHESTRATOR.test(text)) ? 'checked' : roleNamed(texts.map(briefedName).find(Boolean));
  return { prompted: texts.some((text) => /\s|^(?:-p|-i|--print|--prompt)$/.test(text)), launches: role !== 'checked', role };
}

/** Text typed into a terminal is a start only when it reads like a command, not like a sentence. */
const readsLikeCommand = ({ args }) => !args.length || args.some((arg) => /^--?\w/.test(arg) || /^["'/]/.test(arg));

function startsOf(command, options) {
  const { name, args, input, folder } = command;
  if (args.some((arg) => ONLY_SHOWS.has(arg))) return [];
  if (AGENTS.has(name)) return ONLY_ASKS.has(args[0]) ? [] : [{ ...promptStart(args, input), place: folder }];
  const orca = orcaCall(command);
  if (!orca) return [];
  const has = (flag) => option(orca.args, flag) !== undefined;
  const title = option(orca.args, 'title');
  const place = placeOf(orca.args, folder);
  switch (`${orca.group} ${orca.verb}`) {
    case 'agent launch':
    case 'automations create':
    case 'automations edit':
      return [{ ...promptStart(orca.args), title, place }];
    case 'worktree create':
      return has('agent') || has('prompt') ? [{ ...promptStart(orca.args), place: 'new' }] : [];
    case 'terminal create':
    case 'terminal split':
      if (has('agent') || has('prompt')) return [{ ...promptStart(orca.args), title, place }];
      return startsIn(option(orca.args, 'command') ?? '', { ...options, folder: place }).map((start) => ({ ...start, title }));
    case 'terminal send':
      return commandsIn(option(orca.args, 'text') ?? '', options)
        .filter((typed) => !AGENTS.has(typed.name) || readsLikeCommand(typed))
        .flatMap((typed) => startsOf(typed, options));
    default:
      return orca.group === 'orchestration' && BRIEFED.has(orca.verb) ? [{ ...briefStart(orca.verb, orca.args, folder), place }] : [];
  }
}

/**
 * One entry per start: `role` is the role it asks for, 'checked', or null when it names none;
 * `place` is the folder or Orca worktree selector it runs in, `title` the name of its new tab.
 */
export function startsIn(text, options = {}) {
  return commandsIn(text, options).flatMap((command) => startsOf(command, options));
}

const SUBMITS = /^(?:agent launch|terminal (?:create|split|send)|worktree create|automations? (?:create|edit))$/;
const VARIABLE = /^\$/;

/** Every text that reaches an agent as if a person typed it. */
function submitted(text, options) {
  const commands = commandsIn(text, options);
  return commands.flatMap((command, at) => {
    const orca = orcaCall(command);
    if (orca && SUBMITS.test(`${orca.group} ${orca.verb}`)) {
      const typed = ['text', 'command'].map((name) => option(orca.args, name)).filter(Boolean);
      return [...orca.args.map(withoutFlag), ...typed.flatMap((inner) => submitted(inner, options))];
    }
    if (!AGENTS.has(command.name)) return [];
    return [...command.args, command.input, ...(command.piped ? (commands[at - 1]?.args ?? []) : [])];
  });
}

/** A variable can hold the command, so then any word of the text counts. */
function matches(pattern, text, options) {
  const typed = submitted(text, options);
  const found = typed.filter((each) => pattern.test(each));
  if (found.length || !typed.some((each) => VARIABLE.test(each))) return found;
  const words = commandsIn(text, options).flatMap((command) => command.words.map((word) => word.replace(/^\$?\w+=/, '')));
  return words.filter((word) => pattern.test(word));
}

export const startsOrchestrator = (text, options) => matches(ORCHESTRATOR, text, options).length > 0;
export const liftsCap = (text, options) => matches(CAP_LIFT, text, options).length > 0;

/** Each `/subbossman` handed out: `{ slug }` for `resume <slug>`, else `{ issue }`, undefined when not named. */
export const subBossManStarts = (text, options) =>
  matches(SUB_BOSS_MAN, text, options).map((prompt) => {
    const rest = prompt.replace(SUB_BOSS_MAN, '');
    const slug = rest.match(/^\s+resume\s+([\w-]+)/i)?.[1];
    return slug ? { slug } : { issue: rest.match(/^\s+#?(\d+)\b/)?.[1] };
  });
