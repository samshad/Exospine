// Shared by the workflow hooks: is the session that makes this tool call a real Boss Man session?
// The proof is the session's own transcript: `/bossman` was submitted there as a command, by the
// Owner or as the first prompt of a handoff. Reading or mentioning the word does not count.
// Any doubt (no transcript, unreadable, a subagent, an Orca worker) answers false.
import { readFileSync } from 'node:fs';

const BOSSMAN_COMMAND =
  /^\s*(?:<command-message>[^<]*<\/command-message>\s*)?<command-name>\/bossman<\/command-name>/;
const ORCA_WORKER = /^\s*You are a worker started by Orca\b/;

/** The text a person or a launcher submitted, or null for any other transcript row. */
function promptOf(line) {
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    return null;
  }
  if (row?.type !== 'user' || row.isSidechain || row.isMeta) return null;
  const content = row.message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content) || content.some((part) => part?.type === 'tool_result')) return null;
  return content.map((part) => part?.text ?? '').join('\n');
}

export function isBossManSession(input) {
  // A subagent shares the session's transcript path, but never its authority.
  if (!input?.transcript_path || input.agent_id) return false;
  try {
    for (const line of readFileSync(input.transcript_path, 'utf8').split('\n')) {
      const prompt = line ? promptOf(line) : null;
      if (prompt === null) continue;
      if (ORCA_WORKER.test(prompt)) return false;
      if (BOSSMAN_COMMAND.test(prompt)) return true;
    }
  } catch {
    return false;
  }
  return false;
}
