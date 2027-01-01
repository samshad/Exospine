// Tells an agent what it cannot see by itself, each thing once:
//   - the file with the rules of its role
//   - its measured context size at every step of `warningStepsK` and at its own handoff point, for
//     agents guess it far too low
//   - a missing or wrong setting in `.agents/workflow.config.json`
//   - more Leads or workers than the active profile allows, after a start (Claude Code only)
//   - a protected workflow file that changed while its shell command ran; Boss Man hears of it too
// Claude Code runs it after every tool call (PostToolUse, PostToolUseFailure), Antigravity before every
// model call (PreInvocation, the one event there that can add a message).
// It only informs: any problem ends in no message and exit code 0.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { capacityWarning } from '../guard/capacity.mjs';
import { configProblems, readConfig } from '../guard/config.mjs';
import { liveAgents } from '../guard/live.mjs';
import { briefedAs, roleFile, sessionRole } from '../guard/session.mjs';
import { startsIn } from '../guard/starts.mjs';
import { SHELL_TOOL } from '../guard/tools.mjs';
import { ROOT, changesSince, report, sweep, takeReports } from '../guard/watch.mjs';
import { callOf, contextLimits, measuredK, roleOf } from './session-context.mjs';

/** The answer each tool understands. Antigravity wants valid JSON also when there is no message. */
const ANSWERS = {
  claude: (message, event = 'PostToolUse') =>
    message && { hookSpecificOutput: { hookEventName: event, additionalContext: message } },
  agy: (message) => (message ? { injectSteps: [{ systemMessage: { systemMessage: message } }] } : {}),
};

const NOTES = join(ROOT, '.tmp', 'context-size');
const toldFolder = (call) => join(NOTES, call.session);

/** True the first time only. `wx` fails when the file exists, so of several calls at once one speaks. */
function isFirst(call, name) {
  mkdirSync(toldFolder(call), { recursive: true });
  try {
    writeFileSync(join(toldFolder(call), name), '', { flag: 'wx' });
    sweep(NOTES);
    return true;
  } catch {
    return false;
  }
}

/** After a compact the agent has lost its rules, and its size starts again. */
function startAgain(call) {
  let told = [];
  try {
    told = readdirSync(toldFolder(call));
  } catch {
    return; // Nothing told yet.
  }
  if (!told.some((name) => /^\d+$/.test(name))) return;
  for (const name of told) if (/^(?:\d+|role)$/.test(name)) rmSync(join(toldFolder(call), name), { force: true });
}

function roleNotice(call) {
  const name = call.subagent ? undefined : briefedAs(call.transcript);
  const file = name && roleFile(name);
  if (!file || !isFirst(call, 'role')) return null;
  return `Your role is \`${name}\`. Read \`${file}\` now, unless you have, and follow all of it.`;
}

const inK = (limit) => (limit === null ? 'none' : `${limit}k`);

function sizeNotice(call) {
  const size = measuredK(call);
  const limits = contextLimits();
  const role = roleOf(call);
  const { proactiveHandoffK, targetBudgetK, hardCapK } = limits[role];
  const handoff = proactiveHandoffK ?? targetBudgetK ?? null;
  const step = [...limits.warningStepsK, handoff].filter((k) => k !== null && size >= k).sort((a, b) => b - a)[0];
  if (!step) {
    if (size > 0) startAgain(call);
    return null;
  }
  if (!isFirst(call, String(step))) return null;
  return (
    `Measured context size: ${size}k tokens. Your limits as \`${role}\`: ` +
    `hand over by ${inK(handoff)}, hard cap ${inK(hardCapK)}.`
  );
}

function configNotice(call) {
  const problems = configProblems();
  if (!problems.length || !isFirst(call, `config-${problems.join().length}`)) return null;
  return (
    `\`.agents/workflow.config.json\` has a fault: ${problems.slice(0, 5).join('; ')}. ` +
    'Checks that need these settings are off. Do not guess a value: ' +
    `tell ${roleOf(call) === 'bossMan' ? 'the Owner' : 'whoever started you'} now.`
  );
}

function changeNotice(call) {
  // Not `roleOf`: a session without a role has the limits of Boss Man, but not its rights.
  const role = call.subagent ? 'helper agent' : (sessionRole(call.transcript) ?? 'session without a role');
  if (role === 'bossMan') {
    const lines = takeReports();
    if (!lines.length) return null;
    return `Protected workflow files changed while another session ran a command. Check \`git diff\`: ${lines.slice(-3).join(' | ')}`;
  }
  // Antigravity does not say which tool ran; there the guard's mark is used up at the first look.
  if (call.platform === 'claude' && !SHELL_TOOL.test(call.tool)) return null;
  const paths = changesSince(call.session, call.platform === 'claude');
  if (!paths.length) return null;
  report(call.session, role, paths);
  return (
    `Workflow Governance Lock: protected files changed while your command ran: ${paths.slice(0, 8).join(', ')}. ` +
    'If your command did it, stop, touch them no further and report it to whoever started you. Boss Man is told too.'
  );
}

/** Antigravity does not say which tool ran, so there nobody is warned. */
function capacityNotice(call) {
  if (call.platform !== 'claude' || call.subagent || !SHELL_TOOL.test(call.tool)) return null;
  const started = startsIn(String(call.args.command ?? ''), { powershell: call.tool === 'PowerShell' });
  const role = started.some(({ launches }) => launches) ? sessionRole(call.transcript) : null;
  if (!role) return null;
  return capacityWarning({ role, name: briefedAs(call.transcript), tab: process.env.ORCA_TERMINAL_HANDLE }, liveAgents(), readConfig());
}

const messages = [];
let call = null;
let event;
try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  event = input.hook_event_name;
  call = callOf(input);
} catch {
  // Bad input: say nothing.
}
if (call?.session) {
  for (const notice of [sizeNotice, roleNotice, configNotice, changeNotice, capacityNotice]) {
    try {
      messages.push(notice(call));
    } catch {
      // No transcript, or a setting `configNotice` names.
    }
  }
}
const answer = ANSWERS[call?.platform]?.(messages.filter(Boolean).join('\n\n'), event);
if (answer) console.log(JSON.stringify(answer));
