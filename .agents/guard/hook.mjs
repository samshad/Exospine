// Turns each tool's own hook payload into the one call shape of `rules.mjs`, and the verdict back
// into the answer that tool understands. No rules here.
//   Claude Code: `tool_name`, `tool_input`, `transcript_path`, `agent_id`; refuses with exit code 2.
//   Antigravity: `toolCall.{name,args}`, `transcriptPath`, a subagent has its own `conversationId`;
//   refuses with `{"decision":"deny","reason":...}` and exit code 0.
// A crash lets the call through, so a broken guard never locks the Owner or Boss Man out.
import { readFileSync } from 'node:fs';
import { markStarted } from './orders.mjs';
import { registerBossMan } from './register.mjs';
import { decide } from './rules.mjs';
import { briefedAs, sessionRole } from './session.mjs';
import { subBossManStarts } from './starts.mjs';
import { FILE_TOOL, GRAPH_TOOL, pathsOf, READ_TOOL, SEARCH_TOOL } from './tools.mjs';
import { remember } from './watch.mjs';

/** Tools that start a helper agent inside the session itself. */
const HELPER_TOOL = /^(Agent|Task|Workflow|invoke_subagent|define_subagent)$/;

/** Claude Code tools that submit a text later by themselves, like `schedule` in Antigravity. */
const TIMER_TOOL = /^(CronCreate|ScheduleWakeup)$/;

const strings = (values) => values.filter((value) => typeof value === 'string' && value);

/** What a reading tool is asked for, or null for another tool. Only the blind wall looks at it. */
function readOf(name, args) {
  if (GRAPH_TOOL.test(name)) return { isGraph: true };
  if (READ_TOOL.test(name)) return { path: pathsOf(args)[0] ?? '' };
  if (!SEARCH_TOOL.test(name)) return null;
  return {
    isSearch: true,
    path: args.path ?? '',
    pattern: String(args.pattern ?? ''),
    glob: args.glob,
    printsLines: args.output_mode === 'content',
    printsMore: Boolean(args['-A'] || args['-B'] || args['-C'] || args.context || args.multiline),
  };
}

function claudeCall(input) {
  const args = input.tool_input ?? {};
  const call = {
    subagent: Boolean(input.agent_id),
    transcript: input.transcript_path,
    session: input.session_id,
    folder: input.cwd,
    powershell: input.tool_name === 'PowerShell',
    paths: [],
    command: '',
  };
  const read = readOf(input.tool_name ?? '', args);
  if (read) return { ...call, kind: 'read', read };
  if (FILE_TOOL.test(input.tool_name ?? '')) return { ...call, kind: 'file', paths: pathsOf(args) };
  if (HELPER_TOOL.test(input.tool_name ?? '')) return { ...call, kind: 'helper' };
  if (TIMER_TOOL.test(input.tool_name ?? '')) return { ...call, kind: 'prompt', command: String(args.prompt ?? '') };
  return { ...call, kind: 'shell', command: String(args.command ?? '') };
}

function agyCall(input) {
  const name = String(input.toolCall?.name ?? '');
  const args = input.toolCall?.args ?? {};
  const call = {
    subagent: input.conversationId !== input.rootConversationId,
    transcript: input.transcriptPath,
    session: input.conversationId,
    folder: args.Cwd,
    powershell: process.platform === 'win32',
    paths: [],
    command: '',
  };
  if (HELPER_TOOL.test(name)) return { ...call, kind: 'helper' };
  if (name === 'schedule') return { ...call, kind: 'prompt', command: String(args.Prompt ?? '') };
  // `run_command`, typing into a running command (`manage_task`), and `run_workflow` scripts.
  const shell = strings([args.CommandLine, args.Input, args.Script]);
  if (shell.length) return { ...call, kind: 'shell', command: shell.join('\n') };
  const read = readOf(name === 'call_mcp_tool' ? String(args.ToolName ?? '') : name, args);
  if (read) return { ...call, kind: 'read', read };
  // Every other tool with a path counts as a writer, so a renamed tool stays shut.
  const paths = pathsOf(args);
  return { ...call, kind: paths.length ? 'file' : 'other', paths };
}

export function runHook(...rules) {
  let agy = false;
  let reason = null;
  try {
    const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
    agy = 'toolCall' in input;
    const call = agy ? agyCall(input) : claudeCall(input);
    let role;
    const transcriptRole = () => (role === undefined ? (role = sessionRole(call.transcript)) : role);
    call.isBossManTranscript = () => transcriptRole() === 'bossMan';
    call.role = () => (call.subagent ? 'worker' : transcriptRole());
    call.isBossMan = () => call.role() === 'bossMan';
    call.briefedAs = () => briefedAs(call.transcript);
    reason = decide(call, rules);
    if (!reason && call.kind === 'shell' && !call.isBossMan()) remember(input.agent_id ?? call.session);
    // Before the command runs, so that a `git commit` in it already finds the session registered.
    if (!reason && call.kind === 'shell' && rules.includes('gitCheck') && call.isBossMan()) {
      for (const { issue } of subBossManStarts(call.command, call)) if (issue) markStarted(issue);
      registerBossMan({ ...call, tool: agy ? 'agy' : 'claude' });
    }
  } catch (error) {
    process.stderr.write(`Exospine guard failed and let this call through: ${error?.message}\n`);
  }
  if (agy) {
    process.stdout.write(`${JSON.stringify(reason ? { decision: 'deny', reason } : {})}\n`);
  } else if (reason) {
    process.stderr.write(`${reason}\n`);
    process.exitCode = 2;
  }
}
