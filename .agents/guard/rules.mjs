// The rules every tool obeys: the single home of each blocking rule.
// A rule gets one tool call, in the shape `hook.mjs` makes of every tool's own payload:
//   { kind: 'file' | 'read' | 'shell' | 'prompt' | 'helper' | 'other', paths, read, command, folder, powershell, subagent,
//     role(), briefedAs(), isBossMan(), isBossManTranscript() }
// and returns the reason for a refusal, or null. Adapters hold no rules; add a rule only here.
import { fileURLToPath } from 'node:url';
import { blindWall } from './blind.mjs';
import { startRefusal } from './capacity.mjs';
import { readConfig } from './config.mjs';
import { liveAgents } from './live.mjs';
import { subBossManRefusal, tabsOf } from './orders.mjs';
import { coversProtected, isProtectedPath } from './protected.mjs';
import { CHANGES_FOLDER, commandsIn, gitCall } from './shell.mjs';
import { liftsCap, startsIn, startsOrchestrator, subBossManStarts } from './starts.mjs';
import { testRunOf } from './tests.mjs';
import { writesIn } from './writes.mjs';

/** Workflow Governance Lock. EXOSPINE_WORKFLOW_OWNER=1, set before the start, is the Owner's spare key. */
function workflowFiles(call) {
  if (process.env.EXOSPINE_WORKFLOW_OWNER === '1') return null;
  let target = null;
  if (call.kind === 'file') target = call.paths.find(isProtectedPath) ?? null;
  else if (call.kind === 'shell') target = writesIn(call.command, call).find((path) => isProtectedPath(path) || coversProtected(path, call.folder)) ?? null;
  if (!target || call.isBossMan()) return null;
  return (
    `Workflow Governance Lock: "${target}" is protected (Owner + Boss Man ONLY). ` +
    'Leads and Workers are strictly read-only on workflow/governance files. ' +
    'Submit any workflow proposal in writing to Boss Man.'
  );
}

/** A 'prompt' call is text the tool submits later by itself: the same as handing it to an agent. */
const typedFor = (call) => (call.kind === 'prompt' ? `claude '${call.command.replaceAll("'", '')}'` : call.command);

/**
 * Boss Man Start Lock. The Owner types `/bossman`, which is no tool call; a Boss Man launches
 * `/bossman resume` at a handoff. `disable-model-invocation` in the skill stops an agent from
 * loading it in its own session. A 'prompt' call is text the tool will submit later by itself.
 * A Sub Boss Man hands over to Boss Man, who starts the next one.
 */
function bossmanStart(call) {
  const text = typedFor(call);
  if (!startsOrchestrator(text, call)) return null;
  if (call.isBossMan()) {
    const starts = subBossManStarts(text, call);
    const reason = starts.map((start) => subBossManRefusal(start, readConfig())).find(Boolean);
    return reason ? `Boss Man Start Lock: ${reason}` : null;
  }
  return (
    'Boss Man Start Lock: only the Owner or a live Boss Man session may start a Boss Man or a Sub Boss Man. ' +
    'Everyone else writes a handoff file and tells whoever started them. ' +
    'If the Owner wants one, they type `/bossman` or `/subbossman` themselves.'
  );
}

/** Only the Owner lifts a context cap, by typing the command. No agent passes it on, Boss Man included. */
function capLift(call) {
  if (!liftsCap(typedFor(call), call)) return null;
  return 'Context Cap Lock: only the Owner lifts a cap, by typing `/ignore-context-rule` in that session. Hand off instead.';
}

/** Who may start whom. A Boss Man's successor and Sub Boss Men belong to the Start Lock above. */
const MAY_START = {
  bossMan: ['lead'],
  subBossMan: ['lead'],
  lead: ['worker', 'explorer'],
  worker: [],
  explorer: [],
};
const STARTS_ONLY = {
  bossMan: 'Boss Man starts only Leads, Sub Boss Men and its own successor.',
  subBossMan: 'A Sub Boss Man starts only Leads.',
  lead: 'A Lead starts only Workers, never another Lead.',
  worker: 'Workers and helper agents start no other agent.',
  explorer: 'Workers and helper agents start no other agent.',
};

/** Every start goes one step down the tree. A session without a role is the Owner's own: no limit. */
function chainOfCommand(call) {
  const starts = call.kind === 'shell' ? startsIn(call.command, call) : [];
  if (call.kind !== 'helper' && !starts.length) return null;
  const role = call.role();
  if (!role) return null;
  const allowed = MAY_START[role];
  const refuse = (next) => `Chain of Command Lock: ${STARTS_ONLY[role]} ${next}`;
  if (!allowed.length) return refuse('Report to your Lead and let it decide.');
  // A helper agent inside the session is a worker, so only a Lead may use one.
  if (call.kind === 'helper' && !allowed.includes('worker')) return refuse('A helper agent counts as a worker: give the task to a Lead.');
  for (const start of starts) {
    if (start.role === 'checked' || allowed.includes(start.role)) continue;
    if (start.role) {
      return refuse('To hand off, write the handoff file and tell whoever started you; they start the next one.');
    }
    // An agent in an empty tab has no role, and so the rights of the Owner. OPENBOT alone is meant so.
    if (role === 'bossMan' && !start.prompted && start.title === 'OPENBOT') continue;
    return refuse(
      'This start names no known role. Begin the brief with `ROLE: <name>`; ' +
        'with `--spec-file`, write the file first, in a command of its own.',
    );
  }
  return null;
}

/** The Owner's caps on live Leads and Workers. Who may start whom is checked by `chainOfCommand` before. */
function startCaps(call) {
  // A start without a role is the empty `OPENBOT` tab, which is neither.
  const starts = call.kind === 'shell' ? startsIn(call.command, call).filter(({ launches, role }) => launches && role) : [];
  const role = starts.length ? call.role() : null;
  if (!role) return null;
  const reason = startRefusal({ role, tabs: tabsOf(process.env.ORCA_TERMINAL_HANDLE) }, starts.length, liveAgents, readConfig());
  return reason ? `Cap Lock: ${reason}` : null;
}

const RUNNER = fileURLToPath(new URL('../test-run.mjs', import.meta.url)).replaceAll('\\', '/');

/** Every test command goes through `test-run.mjs`: it sets the workers and makes a full run wait for its turn. */
function testRuns(call) {
  if (!commandsIn(call.command, call).some(({ name, args, folder }) => testRunOf(name, args, folder ?? call.folder))) return null;
  return (
    'Test Run Lock: run every test command through the runner, from the folder you test, for example ' +
    `\`node "${RUNNER}" npm run check\` or \`node "${RUNNER}" npx vitest run <files>\`. The same for Playwright tests and for a script that drives a browser. It sets the workers ` +
    'and waits while too many full runs are at work, so start a full run in the background and let it wait.'
  );
}

/** Worktrees hold no hooks, so an agent that starts inside one has no cap and no lock. */
const IN_WORKTREE = /(?:^|[\\/])\.worktrees(?:[\\/]|$)|^new|^(?:branch|name|issue):/;

/** An agent starts in the main checkout. */
function startFolder(call) {
  const starts = call.kind === 'shell' ? startsIn(call.command, call).filter(({ launches }) => launches) : [];
  if (!starts.some(({ place }) => IN_WORKTREE.test(place ?? '')) || !call.role()) return null;
  return (
    'Start Folder Lock: start every agent in the main checkout, never inside `.worktrees/`: no hook works there. ' +
    'Run the command from the main checkout, without `--worktree` or with `--worktree current`, and name the worktree to edit in the brief.'
  );
}

/** Every Git command in the call, with all its words, also those before the verb. */
const gitCalls = (call) =>
  commandsIn(call.command, call).flatMap((command) => {
    const git = gitCall(command);
    return git ? [{ ...git, all: command.args }] : [];
  });

/** An option whose next word is a message or a file, not an option. */
const TAKES_TEXT = /^(?:-[a-z]*[mF]|--message|--file)$/;
/** `-n`, also as in `-an`; not the value joined to another option, as in `-uno` or `-mnews`. */
const SHORT_NO_VERIFY = /^-[^-mFCctuS]*n/;

function skipsHooks({ verb, args, all }) {
  if (all.some((word) => /^core\.hooksPath\b/i.test(word))) return true;
  return args.some((arg, i) => {
    if (TAKES_TEXT.test(args[i - 1] ?? '')) return false;
    return /^--no-v/.test(arg) || (verb === 'commit' && SHORT_NO_VERIFY.test(arg));
  });
}

/** Keeps the Git check (`git-check.mjs`) whole: nobody else skips it or borrows Boss Man's session id. */
function gitCheck(call) {
  if (process.env.EXOSPINE_WORKFLOW_OWNER === '1') return null;
  if (call.subagent && gitCalls(call).some(({ verb }) => /^(?:commit|push)$/.test(verb)) && call.isBossManTranscript()) {
    return 'Workflow Governance Lock: a helper agent inside Boss Man does not commit or push. Report to Boss Man.';
  }
  const skips = gitCalls(call).some(skipsHooks);
  if (!skips || call.isBossMan()) return null;
  return (
    'Workflow Governance Lock: only the Owner or Boss Man may skip or switch off the Git hooks. ' +
    'Run the command without `--no-verify`, `-n` or `core.hooksPath`; if a hook fails, fix the cause.'
  );
}

/** Options of `gh` that come before or between its words and take a value. */
const GH_VALUE = /^(?:-R|--repo|--hostname)$/;
const MERGE_URL = /\/pulls\/[^/\s]+\/merge\b|\/merges\b/;
const MERGE_QUERY = /\b(?:mergePullRequest|enablePullRequestAutoMerge|mergeBranch)\b/;
const WRITES_TO_API = /^(?:-X|--method=|--request=|-Method)?(?:PUT|POST)$/i;

function mergesPullRequest({ name, args }) {
  const isHttp = /^(?:gh|curl|iwr|irm|invoke-webrequest|invoke-restmethod)$/.test(name);
  if (!isHttp || args.includes('--help')) return false;
  const words = args.filter((arg, i) => !/^-/.test(arg) && !GH_VALUE.test(args[i - 1] ?? ''));
  if (name === 'gh' && words[0] === 'pr') return words[1] === 'merge' && !args.includes('--disable-auto');
  if (name === 'gh' && words[0] !== 'api') return false;
  return args.some((arg) => MERGE_QUERY.test(arg)) || (args.some((arg) => MERGE_URL.test(arg)) && args.some((arg) => WRITES_TO_API.test(arg)));
}

/** Of all agents only Boss Man merges. A session without a role is the Owner's own. */
function mergeLock(call) {
  if (!commandsIn(call.command, call).some(mergesPullRequest)) return null;
  if (call.isBossMan() || !call.role()) return null;
  return (
    'Merge Lock: of all agents only Boss Man may merge a pull request. ' +
    'Report that it is green (a Sub Boss Man sets `Status: PR GREEN`) and go on.'
  );
}

/** Stashes are shared by every worktree, so one agent's pop takes another agent's work. */
function gitStash(call) {
  if (!gitCalls(call).some(({ verb, args }) => verb === 'stash' && !/^(?:list|show)$/.test(args[0]))) return null;
  return (
    'git stash is shared by every worktree here, so it is blocked. ' +
    'To run a test against the old code, check the files out with ' +
    '`git show <branch>:<path>`, run it, then restore them; ' +
    'to set work aside, commit it on your task branch.'
  );
}

// `tsc` as a command: at the start, after a separator, after `npx` / `npm exec`, or from `.bin`.
const TSC = /(^|[;&|(\n]\s*|\bnpx\s+|\bnpm\s+exec\s+(--\s+)?|[\\/]\.bin[\\/])tsc(\.cmd)?(?=\s|$|[;&|)])/g;
const BUILD = /(^|\s)(-b|--build)(?=\s|$)/;
const PROJECT = /(^|\s)(-p|--project)\s+("[^"]*"|'[^']*'|\S+)/;
const ROOT_CONFIGS = new Set(['.', './', '.\\', 'tsconfig.json', './tsconfig.json', '.\\tsconfig.json']);

/** True when one tsc segment (its arguments up to the next separator) checks no file. */
function checksNothing(args) {
  if (/(^|\s)(-v|--version|-h|--help|--showConfig|--init)(?=\s|$)/.test(args)) return false;
  if (BUILD.test(args)) return false;
  const project = args.match(PROJECT);
  if (!project) return true;
  return ROOT_CONFIGS.has(project[3].replace(/^["']|["']$/g, ''));
}

/** The root tsconfig.json lists only references, so `tsc --noEmit` exits 0 without reading a file. */
function tscBuildMode(call) {
  const runs = [...call.command.matchAll(TSC)].map(
    (m) => call.command.slice(m.index + m[0].length).split(/;|&&|\|\||\||\n/)[0],
  );
  if (!runs.some(checksNothing)) return null;
  return (
    'The root tsconfig.json lists no files, so this tsc checks nothing and passes. ' +
    'Run `npm run typecheck` (tsc -b), or name a project such as `-p tsconfig.app.json`.'
  );
}

const INTERPRETER = /^(?:python3?|py|node)$/;
const INLINE_SCRIPT = /^(?:-c|-e|-p|--eval|--print)$/;
const DELETES = new Set(['rm', 'remove-item']);

function stuckShape(call) {
  const commands = commandsIn(call.command, call);
  if (commands.some(({ input }) => input)) return 'a heredoc';
  const inline = ({ name, args }) =>
    INTERPRETER.test(name) && args.some((arg, i) => INLINE_SCRIPT.test(args[i - 1] ?? '') && arg.includes('\n'));
  if (commands.some(inline)) return 'a multi-line inline script';
  const deletes = commands.filter(({ name }) => DELETES.has(name));
  if (!deletes.length) return null;
  if (commands.some(({ name }) => CHANGES_FOLDER.has(name))) return 'a delete combined with a directory change';
  if (deletes.some(({ args }) => args.some((arg) => /[*?$]/.test(arg)))) return 'a delete with a glob or a variable';
  return null;
}

/** Claude Code only: the shell shapes it cannot parse wait for a person's "Yes". */
function stuckPrompts(call) {
  if (call.kind !== 'shell') return null;
  const found = stuckShape(call);
  if (!found) return null;
  return (
    `This command has ${found}, which stops the run for a person's approval. ` +
    'Edit files with the Edit or Write tool. Put a script or a message body in a file ' +
    'under `.tmp/` and pass the file (`node .tmp/x.mjs`, `git commit -F`, `gh ... --body-file`). ' +
    'Delete one plain absolute path per command, with no `cd`, glob or variable.'
  );
}

const RULES = { workflowFiles, gitCheck, mergeLock, bossmanStart, capLift, chainOfCommand, startFolder, gitStash, tscBuildMode, stuckPrompts, startCaps, testRuns, blindWall };

/**
 * The one decision: the first refusal among the named rules, or null to allow the call.
 * A rule that crashes does not switch off the ones after it; the crash is thrown when none refuses.
 */
export function decide(call, names) {
  let crash = null;
  for (const name of names) {
    try {
      const reason = RULES[name](call);
      if (reason) return reason;
    } catch (error) {
      crash ??= error;
    }
  }
  if (crash) throw crash;
  return null;
}
