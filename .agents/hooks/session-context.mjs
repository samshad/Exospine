// What the context hooks know about a session, for every tool and model: its tool call, its role, its
// measured size and its limits. The limits live only in `.agents/workflow.config.json`.
// A new tool needs a branch in `callOf` and, when its transcript differs, in `sizeIn`.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig } from '../guard/config.mjs';
import { sessionRole } from '../guard/session.mjs';

/** Throws when the config is missing or broken: there is no second copy of the limits to use. */
export function contextLimits(file) {
  const limits = readConfig(file).contextLimits;
  if (!limits) throw new Error('contextLimits is missing in .agents/workflow.config.json');
  return limits;
}

/** A Claude subagent has its own transcript beside the one of its session. */
function claudeTranscript({ transcript_path: main = '', agent_id: agent }) {
  if (!main || !agent) return main;
  return join(main.replace(/\.jsonl$/, ''), 'subagents', `agent-${agent}.jsonl`);
}

/** Each tool's own hook payload, in one shape. */
export function callOf(input) {
  if ('toolCall' in input || 'transcriptPath' in input) {
    return {
      platform: 'agy',
      transcript: input.transcriptPath ?? '',
      subagent: input.conversationId !== input.rootConversationId,
      session: input.conversationId,
      tool: input.toolCall?.name ?? '',
      args: input.toolCall?.args ?? {},
    };
  }
  return {
    platform: 'claude',
    transcript: claudeTranscript(input),
    subagent: Boolean(input.agent_id),
    session: input.agent_id ?? input.session_id,
    tool: input.tool_name ?? '',
    args: input.tool_input ?? {},
  };
}

/** Bytes read from the end; the larger one only when a huge tool result hides the last reply. */
const TAILS = [256 * 1024, 4 * 1024 * 1024];
const SIZE_LINE = /"usage"|"PLANNER_RESPONSE"|"compact_boundary"/;

/** The context size this line records, or null. A compact makes every earlier size worthless: 0. */
function sizeIn(line, subagent) {
  if (!SIZE_LINE.test(line)) return null;
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    return null; // cut by the tail, or still being written
  }
  if (row.type === 'PLANNER_RESPONSE') return (row.input_tokens ?? 0) + (row.cache_read_tokens ?? 0) || null;
  if (row.isSidechain && !subagent) return null;
  if (row.subtype === 'compact_boundary') return 0;
  if (row.type !== 'assistant') return null;
  const u = row.message?.usage ?? {};
  const parts = [u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens];
  return parts.reduce((sum, n) => sum + (n ?? 0), 0) || null;
}

function* linesFromEnd(file) {
  const fd = openSync(file, 'r');
  try {
    const { size } = fstatSync(fd);
    for (const tail of TAILS) {
      const buffer = Buffer.alloc(Math.min(tail, size));
      readSync(fd, buffer, 0, buffer.length, size - buffer.length);
      yield* buffer.toString('utf8').split('\n').reverse();
      if (tail >= size) return;
    }
  } finally {
    closeSync(fd);
  }
}

/** Thousands of tokens at the last model reply; 0 when not known. */
export function measuredK({ transcript, subagent }) {
  try {
    for (const line of linesFromEnd(transcript)) {
      const size = sizeIn(line, subagent);
      if (size !== null) return Math.floor(size / 1000);
    }
  } catch {
    // No transcript yet.
  }
  return 0;
}

/** The key in `contextLimits`. A helper agent is a worker, the strictest. */
export function roleOf({ transcript, subagent }) {
  if (subagent) return 'worker';
  // No role: the Owner opened it and is there, so it has the limits of Boss Man.
  return sessionRole(transcript) ?? 'bossMan';
}
