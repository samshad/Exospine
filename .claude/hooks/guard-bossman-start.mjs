// PreToolUse hook (Bash, PowerShell): only the Owner or a live Boss Man may start a Boss Man.
// The Owner types `/bossman`, which is no tool call; a Boss Man launches `/bossman resume` at handoff.
// Every other session is refused when it launches, or types into, a session with `/bossman`.
// `disable-model-invocation` in the skill already stops an agent from loading it in its own session.
import { readFileSync } from 'node:fs';
import { isBossManSession } from './bossman-session.mjs';

// `/bossman` as a command word, not as part of a path such as `.agents/skills/bossman/SKILL.md`.
const BOSSMAN = /(?<![\w.~-])\/{1,2}bossman(?![\w/-]|\.\w)/i;
const ORCA_LAUNCH =
  /\borca(?:\.exe|\.cmd)?["']?\s+(?:terminal\s+(?:create|send)|agent\s+launch|worktree\s+create|automations?\s+\w+)\b/i;
const AGENT_LAUNCH =
  /(?:^|[;&|(\n]|\bnpx\s|\bStart-Process\s)\s*(?:\w+=\S*\s+)*["']?(?:claude|agy)(?:\.exe|\.cmd)?["']?\s/i;

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const command = String(input.tool_input?.command ?? '');
const starts = BOSSMAN.test(command) && (ORCA_LAUNCH.test(command) || AGENT_LAUNCH.test(command));

if (starts && !isBossManSession(input)) {
  process.stderr.write(
    'Boss Man Start Lock: only the Owner or a live Boss Man session may start a Boss Man. ' +
      'Leads and Workers report to their own coordinator instead. ' +
      'If the Owner wants a Boss Man, they type `/bossman` themselves.\n',
  );
  process.exit(2);
}
