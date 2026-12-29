// PreToolUse hook (all tools): hard-blocks tool calls once a session reaches its configured
// hardCapK in .agents/workflow.config.json, allowing ONLY handoff/shutdown actions
// (writing a handoff/report file in .tmp/, git WIP commit, or `orca orchestration` mail).
// Zero drift past hardCapK.
import { closeSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULT_CAPS = { bossMan: 250, lead: 230, worker: 200 };
const TAILS = [256 * 1024, 4 * 1024 * 1024];
const HEAD_BYTES = 16 * 1024;

export function loadHardCaps(configPath) {
  try {
    const target = configPath ?? new URL('../../.agents/workflow.config.json', import.meta.url);
    const parsed = JSON.parse(readFileSync(target, 'utf8'));
    const c = parsed?.contextLimits ?? {};
    return {
      bossMan: typeof c.bossMan?.hardCapK === 'number' ? c.bossMan.hardCapK : DEFAULT_CAPS.bossMan,
      lead: typeof c.lead?.hardCapK === 'number' ? c.lead.hardCapK : DEFAULT_CAPS.lead,
      worker: typeof c.worker?.hardCapK === 'number' ? c.worker.hardCapK : DEFAULT_CAPS.worker,
    };
  } catch {
    return { ...DEFAULT_CAPS };
  }
}

function transcriptOf({ transcript_path: main, agent_id: agent }) {
  if (!main) return '';
  if (!agent) return main;
  return join(main.replace(/\.jsonl$/, ''), 'subagents', `agent-${agent}.jsonl`);
}

function tokensOf(line, agent) {
  if (!line.includes('"usage"')) return 0;
  try {
    const row = JSON.parse(line);
    if (row.type !== 'assistant' || (!agent && row.isSidechain)) return 0;
    const u = row.message?.usage ?? {};
    return (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  } catch {
    return 0;
  }
}

export function readMeasuredTokensK(file, agent) {
  if (!file) return 0;
  try {
    const fd = openSync(file, 'r');
    try {
      const { size } = fstatSync(fd);
      if (size === 0) return 0;
      for (const tail of TAILS) {
        const len = Math.min(tail, size);
        const buf = Buffer.alloc(len);
        readSync(fd, buf, 0, len, size - len);
        for (const line of buf.toString('utf8').split('\n').reverse()) {
          const tokens = tokensOf(line, agent);
          if (tokens > 0) return Math.floor(tokens / 1000);
        }
        if (tail >= size) break;
      }
      return 0;
    } finally {
      closeSync(fd);
    }
  } catch {
    return 0;
  }
}

export function detectRole(file, agent) {
  if (agent) return 'worker';
  if (!file) return 'worker';
  try {
    const fd = openSync(file, 'r');
    try {
      const { size } = fstatSync(fd);
      const len = Math.min(HEAD_BYTES, size);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, 0);
      const head = buf.toString('utf8');
      if (/\bTier 1\b|\/bossman\b|You are \*\*Boss Man\*\*/i.test(head)) return 'bossMan';
      if (
        /\bTier 2\b|lead-(?:architect|core-data|frontend-ux|qa-verification|release-security)\b/i.test(
          head,
        )
      ) {
        return 'lead';
      }
      return 'worker';
    } finally {
      closeSync(fd);
    }
  } catch {
    return 'worker';
  }
}

function normalizePath(raw) {
  return String(raw ?? '').replaceAll('\\', '/');
}

function isTmpPath(rawPath) {
  const norm = normalizePath(rawPath);
  return /(?:^|\/)\.tmp\//.test(norm);
}

const ALLOWED_ORCA_HANDOFF =
  /^\s*orca(?:\.exe)?\s+orchestration\s+(?:worker-done|worker_done|ask|reply|send|check|inbox|status)\b/i;

const ALLOWED_BOSSMAN_RESUME =
  /^\s*orca(?:\.exe)?\s+terminal\s+(?:create|send)\b.*\/bossman\s+resume\b/i;

const ALLOWED_GIT_WIP = /^\s*git\s+(?:status|add|commit)\b/i;

export function isHandoffToolAllowed(toolName, toolInput, role = 'worker') {
  const name = String(toolName ?? '');
  const input = toolInput ?? {};

  if (/^(Write|Edit|MultiEdit)$/i.test(name)) {
    const p = input.file_path ?? input.path ?? '';
    return Boolean(p) && isTmpPath(p);
  }

  if (/^(Bash|PowerShell)$/i.test(name)) {
    const cmd = String(input.command ?? '').trim();
    if (!cmd) return false;
    // Block spawning new workers when over cap.
    if (/\bworker-start\b/i.test(cmd)) return false;
    // Reject chained commands that smuggle non-handoff operations.
    if (/[;&|\n]/.test(cmd)) return false;
    if (role === 'bossMan' && ALLOWED_BOSSMAN_RESUME.test(cmd)) return true;
    return ALLOWED_ORCA_HANDOFF.test(cmd) || ALLOWED_GIT_WIP.test(cmd);
  }

  return false;
}

function isOwnerIgnoreCommand(content) {
  if (typeof content === 'string') {
    const trimmed = content.trim();
    return (
      /^\/ignore-context-rule$/i.test(trimmed) ||
      /<command-name>\s*\/ignore-context-rule\s*<\/command-name>/i.test(trimmed)
    );
  }
  if (Array.isArray(content)) {
    if (content.some((part) => part && part.type === 'tool_result')) return false;
    const text = content
      .filter((part) => part && part.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text)
      .join('\n')
      .trim();
    return (
      /^\/ignore-context-rule$/i.test(text) ||
      /<command-name>\s*\/ignore-context-rule\s*<\/command-name>/i.test(text)
    );
  }
  return false;
}

export function hasOwnerIgnoreOverride(file, agent) {
  // Subagents NEVER inherit or activate the Owner's session override.
  if (agent || !file) return false;
  try {
    const raw = readFileSync(file, 'utf8');
    if (!raw.toLowerCase().includes('/ignore-context-rule')) return false;
    for (const line of raw.split('\n')) {
      if (!line.toLowerCase().includes('/ignore-context-rule')) continue;
      try {
        const row = JSON.parse(line);
        if (row.type !== 'user' || row.isSidechain || row.isMeta) continue;
        if (isOwnerIgnoreCommand(row.message?.content)) return true;
      } catch {
        // Ignore malformed lines.
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function evaluateContextCap(input, caps) {
  const file = transcriptOf(input ?? {});
  const measuredK = readMeasuredTokensK(file, input?.agent_id);
  if (measuredK === 0) return { blocked: false, measuredK: 0, role: 'worker', capK: caps.worker };

  const role = detectRole(file, input?.agent_id);
  const capK = caps[role] ?? caps.worker;
  if (measuredK < capK) return { blocked: false, measuredK, role, capK };

  if (hasOwnerIgnoreOverride(file, input?.agent_id)) {
    return { blocked: false, overridden: true, measuredK, role, capK };
  }

  if (isHandoffToolAllowed(input?.tool_name, input?.tool_input, role)) {
    return { blocked: false, measuredK, role, capK };
  }

  return { blocked: true, measuredK, role, capK };
}

if (process.argv[1] && normalizePath(process.argv[1]).endsWith('/enforce-context-cap.mjs')) {
  try {
    const raw = readFileSync(0, 'utf8');
    const input = raw ? JSON.parse(raw) : {};
    const caps = loadHardCaps();
    const res = evaluateContextCap(input, caps);
    if (res.blocked) {
      process.stderr.write(
        `Context Hard Cap Reached (${res.measuredK}k >= ${res.capK}k for role "${res.role}"): ` +
          `tool "${input.tool_name ?? 'unknown'}" is BLOCKED. ` +
          'Only writing a handoff file under .tmp/, a single git status/add/commit WIP command, ' +
          'or an `orca orchestration ask|reply|send|worker-done` call is allowed now. ' +
          'Write your handoff file in .tmp/ and hand off immediately.\n',
      );
      process.exit(2);
    }
  } catch {
    // Fail open on malformed hook stdin so Claude Code never crashes on bad JSON.
    process.exit(0);
  }
}
