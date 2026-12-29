// Single-source-of-truth PreToolUse hook for BOTH Claude Code and Antigravity CLI (`agy`).
// Hard-blocks tool calls once a session reaches its configured `hardCapK` in
// `.agents/workflow.config.json`, allowing ONLY handoff/shutdown actions:
//   - writing/editing a handoff file under `.tmp/`
//   - a single unchained `git status|add|commit` WIP command
//   - a single unchained `orca orchestration worker-done|ask|reply|send|check|inbox|status`
//   - Boss Man ONLY: a single unchained `orca terminal create|send` carrying `/bossman resume`
// Owner-only escape hatch: typing standalone `/ignore-context-rule` exempts THAT session only
// (never subagents, never other sessions, never agent/tool/preamble spoofing).
import { closeSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULT_CAPS = { bossMan: 250, lead: 230, worker: 200 };
const TAILS = [256 * 1024, 4 * 1024 * 1024];
const HEAD_BYTES = 16 * 1024;

export function loadHardCaps(configPath) {
  try {
    const target = configPath ?? new URL('../workflow.config.json', import.meta.url);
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

export function isAgyPayload(input) {
  return Boolean(input && ('toolCall' in input || 'transcriptPath' in input || 'hookEventName' in input));
}

function transcriptOf(input) {
  const main = input?.transcriptPath ?? input?.transcript_path ?? '';
  if (!main) return '';
  const agent = input?.agent_id;
  if (!agent) return main;
  return join(main.replace(/\.jsonl$/, ''), 'subagents', `agent-${agent}.jsonl`);
}

function tokensOf(line, agent) {
  // Claude Code transcript line
  if (line.includes('"usage"')) {
    try {
      const row = JSON.parse(line);
      if (row.type === 'assistant' && (agent || !row.isSidechain)) {
        const u = row.message?.usage ?? {};
        const total =
          (u.input_tokens ?? 0) +
          (u.cache_read_input_tokens ?? 0) +
          (u.cache_creation_input_tokens ?? 0);
        if (total > 0) return total;
      }
    } catch {
      return 0;
    }
  }
  // Antigravity CLI (`agy`) transcript line
  if (line.includes('"PLANNER_RESPONSE"') && line.includes('"input_tokens"')) {
    try {
      const row = JSON.parse(line);
      if (row.type === 'PLANNER_RESPONSE' && typeof row.input_tokens === 'number') {
        return row.input_tokens;
      }
    } catch {
      return 0;
    }
  }
  return 0;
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

  if (/^(Write|Edit|MultiEdit|write_file|edit_file)$/i.test(name)) {
    const p = input.file_path ?? input.path ?? input.Path ?? '';
    return Boolean(p) && isTmpPath(p);
  }

  if (/^(Bash|PowerShell|run_command)$/i.test(name)) {
    const cmd = String(input.command ?? input.CommandLine ?? '').trim();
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

function isStandaloneIgnoreText(raw) {
  const trimmed = String(raw ?? '').trim();
  return (
    /^\/ignore-context-rule$/i.test(trimmed) ||
    /<command-name>\s*\/ignore-context-rule\s*<\/command-name>/i.test(trimmed)
  );
}

function isOwnerIgnoreCommandClaude(content) {
  if (typeof content === 'string') return isStandaloneIgnoreText(content);
  if (Array.isArray(content)) {
    if (content.some((part) => part && part.type === 'tool_result')) return false;
    const text = content
      .filter((part) => part && part.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text)
      .join('\n');
    return isStandaloneIgnoreText(text);
  }
  return false;
}

function isOwnerIgnoreCommandAgy(content) {
  if (typeof content !== 'string') return false;
  const match = content.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  const candidate = match ? match[1] : content;
  return /^\/ignore-context-rule$/i.test(candidate.trim());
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
        // Claude Code explicit user prompt
        if (row.type === 'user' && !row.isSidechain && !row.isMeta) {
          if (isOwnerIgnoreCommandClaude(row.message?.content)) return true;
        }
        // Antigravity CLI (`agy`) explicit user prompt
        if (row.type === 'USER_INPUT' && row.source === 'USER_EXPLICIT') {
          if (isOwnerIgnoreCommandAgy(row.content)) return true;
        }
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
  const agent = input?.agent_id;
  const measuredK = readMeasuredTokensK(file, agent);
  if (measuredK === 0) return { blocked: false, measuredK: 0, role: 'worker', capK: caps.worker };

  const role = detectRole(file, agent);
  const capK = caps[role] ?? caps.worker;
  if (measuredK < capK) return { blocked: false, measuredK, role, capK };

  if (hasOwnerIgnoreOverride(file, agent)) {
    return { blocked: false, overridden: true, measuredK, role, capK };
  }

  const toolName = input?.toolCall?.name ?? input?.tool_name;
  const toolInput = input?.toolCall?.args ?? input?.tool_input;
  if (isHandoffToolAllowed(toolName, toolInput, role)) {
    return { blocked: false, measuredK, role, capK };
  }

  return { blocked: true, measuredK, role, capK };
}

function blockMessage(res, toolName) {
  return (
    `Context Hard Cap Reached (${res.measuredK}k >= ${res.capK}k for role "${res.role}"): ` +
    `tool "${toolName ?? 'unknown'}" is BLOCKED. ` +
    'Only writing a handoff file under .tmp/, a single git status/add/commit WIP command, ' +
    'an `orca orchestration ask|reply|send|worker-done` call, or (Boss Man only) ' +
    '`orca terminal create|send` with `/bossman resume` is allowed now. ' +
    'Write your handoff file in .tmp/ and hand off immediately.'
  );
}

if (process.argv[1] && normalizePath(process.argv[1]).endsWith('/enforce-context-cap.mjs')) {
  try {
    const raw = readFileSync(0, 'utf8');
    const input = raw ? JSON.parse(raw) : {};
    const caps = loadHardCaps();
    const res = evaluateContextCap(input, caps);
    const agy = isAgyPayload(input);
    const toolName = input?.toolCall?.name ?? input?.tool_name;

    if (res.blocked) {
      const msg = blockMessage(res, toolName);
      if (agy) {
        process.stdout.write(`${JSON.stringify({ decision: 'deny', reason: msg })}\n`);
        process.exit(0);
      }
      process.stderr.write(`${msg}\n`);
      process.exit(2);
    }

    if (agy) {
      process.stdout.write('{}\n');
    }
  } catch {
    // Fail open on malformed hook stdin so neither platform crashes on bad JSON.
    process.exit(0);
  }
}
