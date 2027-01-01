// Is a session a real Boss Man session? One proof for every tool, read from the session's transcript:
// `/bossman` was submitted there as a command, by the Owner or as the first prompt of a handoff.
// Reading or mentioning the word does not count. Any doubt (no transcript, unreadable, a subagent,
// an Orca worker) answers false. A new tool needs only its own branch in `promptOf`.
import { readFileSync } from 'node:fs';

const CLAUDE_COMMAND =
  /^\s*(?:<command-message>[^<]*<\/command-message>\s*)?<command-name>\/bossman<\/command-name>/;
const AGY_COMMAND = /^\s*\/bossman(?=\s|$)/;
const ORCA_WORKER = /^\s*You are a worker started by Orca\b/;
const WORTH_PARSING = /\/bossman|worker started by Orca/;

/** The text a person or a launcher submitted, with the tool's command pattern, or null. */
function promptOf(line) {
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    return null;
  }
  if (row?.type === 'USER_INPUT') {
    if (row.source !== 'USER_EXPLICIT') return null;
    const request = String(row.content ?? '').match(/^\s*<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/);
    return request ? { text: request[1], command: AGY_COMMAND } : null;
  }
  if (row?.type !== 'user' || row.isSidechain || row.isMeta) return null;
  const content = row.message?.content;
  if (typeof content === 'string') return { text: content, command: CLAUDE_COMMAND };
  if (!Array.isArray(content) || content.some((part) => part?.type === 'tool_result')) return null;
  return { text: content.map((part) => part?.text ?? '').join('\n'), command: CLAUDE_COMMAND };
}

export function isBossManTranscript(file) {
  if (!file) return false;
  try {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const prompt = WORTH_PARSING.test(line) ? promptOf(line) : null;
      if (!prompt) continue;
      if (ORCA_WORKER.test(prompt.text)) return false;
      if (prompt.command.test(prompt.text)) return true;
    }
  } catch {
    return false;
  }
  return false;
}
