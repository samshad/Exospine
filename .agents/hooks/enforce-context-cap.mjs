// PreToolUse hook for every tool: once a session reaches its role's `hardCapK`
// (`contextLimits` in `.agents/workflow.config.json`), only handing over is allowed, one or more of:
//   - writing or reading a file under `.tmp/`
//   - `git status|add|commit`, also with `-C <worktree>` or after a `cd`
//   - `orca orchestration ask|reply|send|check|inbox|worker-list|worker-release`, and stopping its own timers
//   - Boss Man alone: one `orca agent launch` or `orca terminal create|send` with `/bossman resume`
// The Owner's `/ignore-context-rule` lifts the cap for that one session, never for its subagents.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { promptsOf, readTranscript } from '../guard/session.mjs';
import { CHANGES_FOLDER, commandsIn, gitCall, orcaCall } from '../guard/shell.mjs';
import { FILE_TOOL, SHELL_TOOL, pathsOf } from '../guard/tools.mjs';
import { callOf, contextLimits, measuredK, roleOf } from './session-context.mjs';

const POWERSHELL = /^PowerShell$/i;
const TMP_PATH = /(?:^|\/)\.tmp\//;
const GIT_HANDOFF = new Set(['status', 'add', 'commit', 'log', 'rev-parse']);
const ORCA_HANDOFF = new Set(['ask', 'reply', 'send', 'check', 'inbox', 'task-update', 'worker-list', 'worker-release']);
/** They only stop what this session started. */
const TIDY_TOOL = /^(?:CronDelete|CronList|TaskStop)$/;
const READ_TOOL = /^(?:Read|read_file)$/;
/** Small helpers around a handoff command; `$?` is the test in `if ($?) { ... }`. */
const HARMLESS = new Set(['if', '$?', 'echo', 'out-null']);
/** These only shorten what comes down a pipe; with a file they would read it. */
const TRIMS = new Set(['head', 'tail', 'select-object']);
const READS = new Set(['cat', 'get-content', 'mkdir']);
const IN_TMP = /(?:^|\/)\.tmp(?:\/|$)/;
const ORCA_LAUNCH = /^(?:agent launch|terminal (?:create|send))$/;
const BOSS_MAN_RESUME = /(?:^|[\s'"=])\/{1,2}bossman\s+resume\b/i;

function isHandoffCommand(command, role) {
  if (!command.writes.every((path) => TMP_PATH.test(path.replaceAll('\\', '/')))) return false;
  if (CHANGES_FOLDER.has(command.name) || HARMLESS.has(command.name)) return true;
  const paths = command.args.filter((arg) => !/^-/.test(arg)).map((arg) => arg.replaceAll('\\', '/'));
  if (TRIMS.has(command.name)) return command.piped === true && paths.every((path) => /^\d+$/.test(path));
  if (READS.has(command.name)) return paths.length > 0 && paths.every((path) => IN_TMP.test(path) && !path.includes('..'));
  const git = gitCall(command);
  if (git?.verb === 'diff') return git.args.includes('--stat');
  if (git) return GIT_HANDOFF.has(git.verb);
  const orca = orcaCall(command);
  if (!orca) return false;
  if (orca.group === 'orchestration') return ORCA_HANDOFF.has(orca.verb);
  // To find the tab the handoff goes to.
  if (orca.group === 'terminal' && orca.verb === 'list') return true;
  const launches = ORCA_LAUNCH.test(`${orca.group} ${orca.verb}`);
  return role === 'bossMan' && launches && orca.args.some((arg) => BOSS_MAN_RESUME.test(arg));
}

export function isHandoff({ tool, args }, role) {
  if (TIDY_TOOL.test(tool)) return true;
  if (FILE_TOOL.test(tool) || READ_TOOL.test(tool)) {
    const paths = pathsOf(args);
    return paths.length > 0 && paths.every((path) => TMP_PATH.test(path.replaceAll('\\', '/')) && !path.includes('..'));
  }
  if (!SHELL_TOOL.test(tool)) return false;
  const text = String(args.command ?? args.CommandLine ?? '');
  const powershell = POWERSHELL.test(tool) || (tool === 'run_command' && process.platform === 'win32');
  const commands = commandsIn(text, { powershell });
  return commands.length > 0 && commands.every((command) => isHandoffCommand(command, role));
}

const IGNORE = 'ignore-context-rule';
const IGNORE_TYPED = new RegExp(`^\\s*/${IGNORE}(?!\\S)`, 'i');

/** The command must open the prompt. The guard refuses every agent that tries to send it. */
export function isLiftedByOwner({ platform, transcript, subagent }) {
  if (subagent) return false;
  for (const { text, command } of promptsOf(readTranscript(transcript), new RegExp(IGNORE, 'i'))) {
    if (IGNORE_TYPED.test(text) || (platform === 'claude' && command === IGNORE)) return true;
  }
  return false;
}

/** The reason for a refusal, or null to allow the call. */
export function refusal(call, limits) {
  const size = measuredK(call);
  if (!size) return null;
  const role = roleOf(call);
  const cap = limits[role]?.hardCapK;
  if (cap === null) return null; // no cap
  if (typeof cap !== 'number') throw new Error(`contextLimits.${role}.hardCapK is not a number`);
  if (size < cap || isHandoff(call, role) || isLiftedByOwner(call)) return null;
  return (
    `Context Hard Cap Reached (${size}k >= ${cap}k for role "${role}"): tool "${call.tool}" is BLOCKED. ` +
    'Only these work now: writing and reading files under .tmp/, `git status|add|commit` (also `git -C <worktree>`), ' +
    '`orca orchestration ask|reply|send` (report with `send --type worker_done`), or, for Boss Man alone, ' +
    '`orca agent launch` with `/bossman resume`. Write the handoff file, then tell whoever started you.'
  );
}

function main() {
  let platform;
  let reason = null;
  try {
    const call = callOf(JSON.parse(readFileSync(0, 'utf8') || '{}'));
    platform = call.platform;
    reason = refusal(call, contextLimits());
  } catch (error) {
    // Let the call through, or a broken config could not be mended. Exit code 1 shows the message.
    process.stderr.write(`The context cap is OFF, its hook failed: ${error?.message}\n`);
    process.exitCode = platform === 'agy' ? 0 : 1;
  }
  if (platform === 'agy') {
    process.stdout.write(`${JSON.stringify(reason ? { decision: 'deny', reason } : {})}\n`);
  } else if (reason) {
    process.stderr.write(`${reason}\n`);
    process.exitCode = 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
