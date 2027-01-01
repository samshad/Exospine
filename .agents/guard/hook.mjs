// Turns each tool's own hook payload into the one call shape of `rules.mjs`, and the verdict back
// into the answer that tool understands. No rules here.
//   Claude Code: `tool_name`, `tool_input`, `transcript_path`, `agent_id`; refuses with exit code 2.
//   Antigravity: `toolCall.{name,args}`, `transcriptPath`, a subagent has its own `conversationId`;
//   refuses with `{"decision":"deny","reason":...}` and exit code 0.
// A crash lets the call through, so a broken guard never locks the Owner or Boss Man out.
import { readFileSync } from 'node:fs';
import { registerBossMan } from './register.mjs';
import { decide } from './rules.mjs';
import { isBossManTranscript } from './session.mjs';

const CLAUDE_FILE_TOOL = /^(Edit|Write|MultiEdit|NotebookEdit)$/i;

const strings = (values) => values.filter((value) => typeof value === 'string' && value);

function claudeCall(input) {
  const args = input.tool_input ?? {};
  const call = {
    subagent: Boolean(input.agent_id),
    transcript: input.transcript_path,
    session: input.session_id,
    paths: [],
    command: '',
  };
  if (CLAUDE_FILE_TOOL.test(input.tool_name ?? '')) {
    return { ...call, kind: 'file', paths: strings([args.file_path, args.path, args.notebook_path]) };
  }
  return { ...call, kind: 'shell', command: String(args.command ?? '') };
}

function agyCall(input) {
  const name = String(input.toolCall?.name ?? '');
  const args = input.toolCall?.args ?? {};
  const call = {
    subagent: input.conversationId !== input.rootConversationId,
    transcript: input.transcriptPath,
    session: input.conversationId,
    paths: [],
    command: '',
  };
  if (name === 'schedule') return { ...call, kind: 'prompt', command: String(args.Prompt ?? '') };
  // `run_command`, typing into a running command (`manage_task`), and `run_workflow` scripts.
  const shell = strings([args.CommandLine, args.Input, args.Script]);
  if (shell.length) return { ...call, kind: 'shell', command: shell.join('\n') };
  // Every tool with a path counts as a writer unless it is the reader, so a renamed tool stays shut.
  const paths = name === 'read_file' ? [] : strings([args.Path]);
  return { ...call, kind: paths.length ? 'file' : 'other', paths };
}

export function runHook(...rules) {
  let agy = false;
  let reason = null;
  try {
    const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
    agy = 'toolCall' in input;
    const call = agy ? agyCall(input) : claudeCall(input);
    let proof;
    call.isBossManTranscript = () => (proof ??= isBossManTranscript(call.transcript));
    call.isBossMan = () => !call.subagent && call.isBossManTranscript();
    reason = decide(call, rules);
    // Before the command runs, so that a `git commit` in it already finds the session registered.
    if (!reason && call.kind === 'shell' && rules.includes('gitCheck') && call.isBossMan()) {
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
