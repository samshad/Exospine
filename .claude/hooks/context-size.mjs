// PostToolUse hook (every tool): tells an agent its measured context size when it crosses a step.
// Agents guess their own size far too low. The size comes from the last model reply in the agent's
// own transcript; a subagent has its own file beside the session's. It only informs: any problem
// ends in no output and exit 0.
import {
  closeSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const FIRST_STEPS = [120, 150, 170];
/** Bytes read from the end; the next size is tried only when a huge tool result hides the reply. */
const TAILS = [256 * 1024, 4 * 1024 * 1024];

function transcriptOf({ transcript_path: main, agent_id: agent }) {
  if (!agent) return main;
  return join(main.replace(/\.jsonl$/, ''), 'subagents', `agent-${agent}.jsonl`);
}

/** The tokens of one transcript line, or 0 when it is not a model reply of this agent. */
function tokensOf(line, agent) {
  if (!line.includes('"usage"')) return 0;
  try {
    const row = JSON.parse(line);
    if (row.type !== 'assistant' || (!agent && row.isSidechain)) return 0;
    const u = row.message?.usage ?? {};
    const parts = [u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens];
    return parts.reduce((sum, n) => sum + (n ?? 0), 0);
  } catch {
    return 0; // a line cut by the tail, or one still being written
  }
}

function lastSize(file, agent) {
  const fd = openSync(file, 'r');
  try {
    const { size } = fstatSync(fd);
    for (const tail of TAILS) {
      const buffer = Buffer.alloc(Math.min(tail, size));
      readSync(fd, buffer, 0, buffer.length, size - buffer.length);
      for (const line of buffer.toString('utf8').split('\n').reverse()) {
        const tokens = tokensOf(line, agent);
        if (tokens > 0) return tokens;
      }
      if (tail >= size) break;
    }
    return 0;
  } finally {
    closeSync(fd);
  }
}

function stepOf(thousands) {
  if (thousands >= 200) return Math.floor(thousands / 10) * 10;
  return FIRST_STEPS.findLast((step) => thousands >= step);
}

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const thousands = Math.floor(lastSize(transcriptOf(input), input.agent_id) / 1000);
  const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd;
  const told = join(root, '.tmp', 'context-size', input.agent_id ?? input.session_id);
  const step = stepOf(thousands);
  if (step) {
    mkdirSync(told, { recursive: true });
    // `wx` fails when the file exists, so of several calls at once only one speaks.
    writeFileSync(join(told, String(step)), '', { flag: 'wx' });
    const additionalContext = `Measured context size: ${thousands}k tokens. Follow the limit in your brief.`;
    console.log(
      JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext } }),
    );
  } else if (thousands > 0 && existsSync(told)) {
    rmSync(told, { recursive: true, force: true }); // the context was compacted: start again
  }
} catch {
  // Already told, no transcript, or bad input: say nothing.
}
