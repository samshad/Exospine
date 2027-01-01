// Who started this session, and as what? The one reader of submitted prompts, for every tool.
// A session is Boss Man (or Sub Boss Man) when `/bossman` (or `/subbossman`) was submitted there as a
// command, by the Owner or as the first prompt of a handoff. Reading or mentioning the word does not
// count. Any doubt (no transcript, unreadable, a subagent, an Orca worker) proves nothing.
// A new tool needs only its own branch in `promptOf`.
import { readFileSync } from 'node:fs';

const CLAUDE_COMMAND =
  /^\s*(?:<command-message>[^<]*<\/command-message>\s*)?<command-name>\/([\w-]+)<\/command-name>/;
const AGY_COMMAND = /^\s*\/([\w-]+)(?=\s|$)/;
const AGY_REQUEST = /^\s*<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/;
const ORCA_WORKER = /^\s*You are a worker started by Orca\b/;
const ORCHESTRATOR_LINE = /\/(?:sub)?bossman|worker started by Orca/;

const prompt = (text, command) => ({
  text,
  command: text.match(command)?.[1] ?? null,
  isOrcaWorker: ORCA_WORKER.test(text),
});

/** The prompt a person or a launcher submitted in this transcript line, or null. */
function promptOf(line) {
  let row;
  try {
    row = JSON.parse(line);
  } catch {
    return null;
  }
  if (row?.type === 'USER_INPUT') {
    if (row.source !== 'USER_EXPLICIT') return null;
    const request = String(row.content ?? '').match(AGY_REQUEST);
    return request ? prompt(request[1], AGY_COMMAND) : null;
  }
  if (row?.type !== 'user' || row.isSidechain || row.isMeta) return null;
  const content = row.message?.content;
  if (typeof content === 'string') return prompt(content, CLAUDE_COMMAND);
  if (!Array.isArray(content) || content.some((part) => part?.type === 'tool_result')) return null;
  return prompt(content.map((part) => part?.text ?? '').join('\n'), CLAUDE_COMMAND);
}

export function readTranscript(file) {
  try {
    return file ? readFileSync(file, 'utf8') : '';
  } catch {
    return '';
  }
}

/** The submitted prompts, in order, read only from lines that match `worthParsing`. */
export function* promptsOf(transcript, worthParsing) {
  for (const line of transcript.split('\n')) {
    const found = worthParsing.test(line) ? promptOf(line) : null;
    if (found) yield found;
  }
}

/** 'bossMan', 'subBossMan' or null. Boss Man wins: only the Owner or a Boss Man can submit it. */
export function orchestratorRole(file) {
  let role = null;
  for (const { command, isOrcaWorker } of promptsOf(readTranscript(file), ORCHESTRATOR_LINE)) {
    if (isOrcaWorker) return role;
    if (command === 'bossman') return 'bossMan';
    if (command === 'subbossman') role = 'subBossMan';
  }
  return role;
}

export const isBossManTranscript = (file) => orchestratorRole(file) === 'bossMan';

const USER_LINE = /"user"|"USER_INPUT"/;
const TASK_MARK = '=== TASK ===';
const ROLE_LINE = /^(?:\\[nr]|\s)*ROLE:\s*([a-z-]+)/i;
const WORKERS = new Set(['implementer', 'test-writer', 'browser-walker', 'specialist']);

/** The name on the `ROLE:` line that opens a brief. */
export const briefedName = (brief) => brief.match(ROLE_LINE)?.[1];

/** The role behind that name (a key in `contextLimits`), or null for an unknown name. */
export function roleNamed(name) {
  const known = name?.toLowerCase() ?? '';
  if (known.startsWith('lead-')) return 'lead';
  if (known === 'explorer') return 'explorer';
  return WORKERS.has(known) ? 'worker' : null;
}

function briefOf(file) {
  const transcript = readTranscript(file);
  const opening = promptsOf(transcript, USER_LINE).next().value;
  if (!opening) return { isBriefed: false };
  if (!opening.isOrcaWorker) {
    const name = briefedName(opening.text);
    return { isBriefed: Boolean(name), name };
  }
  const at = transcript.indexOf(TASK_MARK);
  const start = at + TASK_MARK.length;
  return { isBriefed: true, name: at < 0 ? undefined : briefedName(transcript.slice(start, start + 200)) };
}

/** The name in the brief this session started with, such as `lead-core-data`, or undefined. */
export const briefedAs = (file) => briefOf(file).name?.toLowerCase();

/** The file with the rules of that role, or null for an unknown name. */
export function roleFile(name) {
  if (!roleNamed(name)) return null;
  return name.startsWith('lead-') ? `.agents/skills/${name}/SKILL.md` : `.agents/agents/${name}/agent.md`;
}

/**
 * The role of a session, or null for one that a person opened without any role. An Orca worker is a
 * 'worker', the strictest, until its brief names more. Orca delivers the brief after its own prompt.
 */
export function sessionRole(file) {
  const orchestrator = orchestratorRole(file);
  if (orchestrator) return orchestrator;
  const { isBriefed, name } = briefOf(file);
  return isBriefed ? (roleNamed(name) ?? 'worker') : null;
}
