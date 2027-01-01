// PreToolUse hook (Edit/Write/MultiEdit/NotebookEdit and Bash/PowerShell):
// Defense-in-depth enforcement of the Workflow Governance Lock (Owner + Boss Man ONLY).
// Claude Code hooks do not run in Antigravity CLI and env vars can be spoofed in shell commands,
// so git-diff auditing by lead-release-security and Boss Man remains the authoritative gate.
// A session started with the `/bossman` command is Boss Man and passes (bossman-session.mjs);
// EXOSPINE_WORKFLOW_OWNER=1, set before the start, is the spare key for an Owner session.
import { readFileSync } from 'node:fs';
import { isBossManSession } from './bossman-session.mjs';

if (process.env.EXOSPINE_WORKFLOW_OWNER === '1') {
  process.exit(0);
}

const PROTECTED_EXACT = new Set([
  'AGENTS.md',
  'CLAUDE.md',
  'skills-lock.json',
  'docs/DELIVERY.md',
  'docs/release-checklist.md',
  'scripts/check-app-only.mjs',
  'scripts/check-app-only.test.mjs',
  'scripts/check-trailers.mjs',
  'scripts/check-trailers.test.mjs',
  'scripts/check-domain-contract-map.mjs',
  'scripts/contract-map-homes.mjs',
  'scripts/contract-map-shared.mjs',
  'scripts/contract-map-baseline.json',
  'scripts/contract-map.test.mjs',
  'scripts/worktree.ps1',
]);

const PROTECTED_PREFIXES = ['.agents/', '.claude/', 'docs/agents/'];
const PROTECTED_HOOK_TEST = /^scripts\/[^/]*-hook[^/]*\.test\.mjs$/;

function normalizePath(raw) {
  return String(raw ?? '')
    .replaceAll('\\', '/')
    .replace(/^\.\//, '');
}

export function isProtectedPath(rawPath) {
  const norm = normalizePath(rawPath);
  if (!norm) return false;
  // Strip any leading drive/repo prefix by checking both full path and suffixes after known roots.
  const candidates = [norm];
  for (const anchor of [
    '/.agents/',
    '/.claude/',
    '/docs/agents/',
    '/docs/DELIVERY.md',
    '/docs/release-checklist.md',
    '/scripts/',
    '/AGENTS.md',
    '/CLAUDE.md',
    '/skills-lock.json',
  ]) {
    const idx = norm.lastIndexOf(anchor);
    if (idx !== -1) candidates.push(norm.slice(idx + 1));
  }
  return candidates.some(
    (p) =>
      PROTECTED_EXACT.has(p) ||
      PROTECTED_PREFIXES.some((prefix) => p.startsWith(prefix)) ||
      PROTECTED_HOOK_TEST.test(p),
  );
}

const SHELL_WRITE_OP =
  /(>>?|Set-Content|Add-Content|Out-File|New-Item|Remove-Item|Move-Item|Rename-Item|Copy-Item|\b(?:rm|mv|cp|tee|unlink|truncate)\b|\bsed\s+-i\b|\bgit\s+(?:rm|mv)\b|writeFile|rmSync|renameSync)/i;

/** Redirects that write no file: `2>&1`, `>/dev/null`, `2>$null`. */
const HARMLESS_REDIRECT = /\d?>&\d(?!\w)|[\d&*]?>>?\s*(?:\/dev\/null|\$null|NUL)(?![\w./\\-])/gi;

const PROTECTED_SHELL_TOKEN =
  /(?:^|[\s"'`=;(/\\])(?:\.agents\/[^\s"'`;)]*|\.claude\/[^\s"'`;)]*|docs\/agents\/[^\s"'`;)]*|docs\/DELIVERY\.md|docs\/release-checklist\.md|AGENTS\.md|CLAUDE\.md|skills-lock\.json|scripts\/(?:check-app-only(?:\.test)?\.mjs|check-trailers(?:\.test)?\.mjs|check-domain-contract-map\.mjs|contract-map(?:-(?:homes|shared)\.mjs|-baseline\.json|\.test\.mjs)|worktree\.ps1|[^/\s"'`]*-hook[^/\s"'`]*\.test\.mjs))(?=$|[\s"'`;)/\\])/;

export function isBlockedShellCommand(command) {
  const text = String(command ?? '').replaceAll('\\', '/');
  if (!SHELL_WRITE_OP.test(text.replace(HARMLESS_REDIRECT, ' '))) return false;
  return PROTECTED_SHELL_TOKEN.test(text);
}

function block(target) {
  process.stderr.write(
    `Workflow Governance Lock: "${target}" is protected (Owner + Boss Man ONLY). ` +
      'Leads and Workers are strictly read-only on workflow/governance files. ' +
      'Submit any workflow proposal in writing to Boss Man.\n',
  );
  process.exit(2);
}

// Only execute main CLI logic when invoked directly (not when imported by tests).
if (process.argv[1] && normalizePath(process.argv[1]).endsWith('/protect-workflow-files.mjs')) {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const toolName = String(input.tool_name ?? '');
  const toolInput = input.tool_input ?? {};

  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/i.test(toolName)) {
    for (const key of ['file_path', 'path', 'notebook_path']) {
      if (toolInput[key] && isProtectedPath(toolInput[key]) && !isBossManSession(input)) {
        block(toolInput[key]);
      }
    }
  } else if (/^(Bash|PowerShell)$/i.test(toolName)) {
    const cmd = String(toolInput.command ?? '');
    if (isBlockedShellCommand(cmd) && !isBossManSession(input)) {
      block(cmd.slice(0, 120));
    }
  }
}
