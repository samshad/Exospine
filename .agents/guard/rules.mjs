// The rules every tool obeys: the single home of the protected paths and of each blocking rule.
// A rule gets one tool call, in the shape `hook.mjs` makes of every tool's own payload:
//   { kind: 'file' | 'shell' | 'prompt' | 'other', paths, command, subagent, isBossMan(), isBossManTranscript() }
// and returns the reason for a refusal, or null. Adapters hold no rules; add a rule only here.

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
  '.git/exospine-boss-man.json',
]);
const PROTECTED_PREFIXES = ['.agents/', '.claude/', 'docs/agents/', '.git/hooks/'];
const PROTECTED_HOOK_TEST = /^scripts\/[^/]*-hook[^/]*\.test\.mjs$/;
const ANCHORS = [
  '/.agents/',
  '/.claude/',
  '/docs/agents/',
  '/docs/DELIVERY.md',
  '/docs/release-checklist.md',
  '/scripts/',
  '/AGENTS.md',
  '/CLAUDE.md',
  '/skills-lock.json',
  '/.git/',
];

export function isProtectedPath(rawPath) {
  const norm = String(rawPath ?? '')
    .replaceAll('\\', '/')
    .replace(/^\.\//, '');
  if (!norm) return false;
  // Strip any leading drive/repo prefix by checking both the full path and the part after known roots.
  const candidates = [norm];
  for (const anchor of ANCHORS) {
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
  /(?:^|[\s"'`=;(/\\])(?:\.git\/hooks\/[^\s"'`;)]*|\.git\/exospine-boss-man\.json|\.agents\/[^\s"'`;)]*|\.claude\/[^\s"'`;)]*|docs\/agents\/[^\s"'`;)]*|docs\/DELIVERY\.md|docs\/release-checklist\.md|AGENTS\.md|CLAUDE\.md|skills-lock\.json|scripts\/(?:check-app-only(?:\.test)?\.mjs|check-trailers(?:\.test)?\.mjs|check-domain-contract-map\.mjs|contract-map(?:-(?:homes|shared)\.mjs|-baseline\.json|\.test\.mjs)|worktree\.ps1|[^/\s"'`]*-hook[^/\s"'`]*\.test\.mjs))(?=$|[\s"'`;)/\\])/;

function writesProtectedPath(command) {
  const text = command.replaceAll('\\', '/');
  return SHELL_WRITE_OP.test(text.replace(HARMLESS_REDIRECT, ' ')) && PROTECTED_SHELL_TOKEN.test(text);
}

/** Workflow Governance Lock. EXOSPINE_WORKFLOW_OWNER=1, set before the start, is the Owner's spare key. */
function workflowFiles(call) {
  if (process.env.EXOSPINE_WORKFLOW_OWNER === '1') return null;
  let target = null;
  if (call.kind === 'file') target = call.paths.find(isProtectedPath) ?? null;
  else if (call.kind === 'shell' && writesProtectedPath(call.command)) target = call.command.slice(0, 120);
  if (!target || call.isBossMan()) return null;
  return (
    `Workflow Governance Lock: "${target}" is protected (Owner + Boss Man ONLY). ` +
    'Leads and Workers are strictly read-only on workflow/governance files. ' +
    'Submit any workflow proposal in writing to Boss Man.'
  );
}

// `/bossman` as a command word, not as part of a path such as `.agents/skills/bossman/SKILL.md`.
const BOSSMAN = /(?<![\w.~-])\/{1,2}bossman(?![\w/-]|\.\w)/i;
const ORCA_LAUNCH =
  /\borca(?:\.exe|\.cmd)?["']?\s+(?:terminal\s+(?:create|send)|agent\s+launch|worktree\s+create|automations?\s+\w+)\b/i;
const AGENT_LAUNCH =
  /(?:^|[;&|(\n]|\bnpx\s|\bStart-Process\s)\s*(?:\w+=\S*\s+)*["']?(?:claude|agy)(?:\.exe|\.cmd)?["']?\s/i;

/**
 * Boss Man Start Lock. The Owner types `/bossman`, which is no tool call; a Boss Man launches
 * `/bossman resume` at a handoff. `disable-model-invocation` in the skill stops an agent from
 * loading it in its own session. A 'prompt' call is text the tool will submit later by itself.
 */
function bossmanStart(call) {
  const launches =
    call.kind === 'prompt' || ORCA_LAUNCH.test(call.command) || AGENT_LAUNCH.test(call.command);
  if (!launches || !BOSSMAN.test(call.command) || call.isBossMan()) return null;
  return (
    'Boss Man Start Lock: only the Owner or a live Boss Man session may start a Boss Man. ' +
    'Leads and Workers report to their own coordinator instead. ' +
    'If the Owner wants a Boss Man, they type `/bossman` themselves.'
  );
}

// `git`, then any options (`-C <dir>`, `-c k=v`), then the subcommand.
const git = (subcommand) =>
  new RegExp(
    `(^|[\\s;&|(\`])git(\\s+-{1,2}[\\w-]+(=\\S+|\\s+("[^"]*"|'[^']*'|[^\\s-]\\S*))?)*\\s+${subcommand}`,
  );
const GIT_STASH = git('stash\\b');
const GIT_RECORD = git('(commit|push)\\b');
const GIT_UNCHECKED = git(
  '(\\w+\\b[^;&|\\n]*\\s--no-verify\\b|commit(\\s+-[\\w-]+)*\\s+-[a-z]*n[a-z]*(?=\\s|$))',
);
const HOOKS_PATH = /\bgit\b[^;&|\n]*\bcore\.hooksPath\b/i;

/** Keeps the Git check (`git-check.mjs`) whole: nobody else skips it or borrows Boss Man's session id. */
function gitCheck(call) {
  if (process.env.EXOSPINE_WORKFLOW_OWNER === '1') return null;
  if (call.subagent && GIT_RECORD.test(call.command) && call.isBossManTranscript()) {
    return 'Workflow Governance Lock: a helper agent inside Boss Man does not commit or push. Report to Boss Man.';
  }
  const skips = GIT_UNCHECKED.test(call.command) || HOOKS_PATH.test(call.command);
  if (!skips || call.isBossMan()) return null;
  return (
    'Workflow Governance Lock: only the Owner or Boss Man may skip or switch off the Git hooks. ' +
    'Run the command without `--no-verify`, `-n` or `core.hooksPath`; if a hook fails, fix the cause.'
  );
}

/** Stashes are shared by every worktree, so one agent's pop takes another agent's work. */
function gitStash(call) {
  if (!GIT_STASH.test(call.command)) return null;
  return (
    'git stash is shared by every worktree here, so it is blocked. ' +
    'To run a test against the old code, check the files out with ' +
    '`git show <branch>:<path>`, run it, then restore them; ' +
    'to set work aside, commit it on your task branch.'
  );
}

// `tsc` as a command: at the start, after a separator, after `npx` / `npm exec`, or from `.bin`.
const TSC = /(^|[;&|(\n]\s*|\bnpx\s+|\bnpm\s+exec\s+(--\s+)?|[\\/]\.bin[\\/])tsc(\.cmd)?(?=\s|$|[;&|)])/g;
const BUILD = /(^|\s)(-b|--build)(?=\s|$)/;
const PROJECT = /(^|\s)(-p|--project)\s+("[^"]*"|'[^']*'|\S+)/;
const ROOT_CONFIGS = new Set(['.', './', '.\\', 'tsconfig.json', './tsconfig.json', '.\\tsconfig.json']);

/** True when one tsc segment (its arguments up to the next separator) checks no file. */
function checksNothing(args) {
  if (BUILD.test(args)) return false;
  const project = args.match(PROJECT);
  if (!project) return true;
  return ROOT_CONFIGS.has(project[3].replace(/^["']|["']$/g, ''));
}

/** The root tsconfig.json lists only references, so `tsc --noEmit` exits 0 without reading a file. */
function tscBuildMode(call) {
  const runs = [...call.command.matchAll(TSC)].map(
    (m) => call.command.slice(m.index + m[0].length).split(/;|&&|\|\||\||\n/)[0],
  );
  if (!runs.some(checksNothing)) return null;
  return (
    'The root tsconfig.json lists no files, so this tsc checks nothing and passes. ' +
    'Run `npm run typecheck` (tsc -b), or name a project such as `-p tsconfig.app.json`.'
  );
}

const HEREDOC = /<<-?\s*['"]?[A-Za-z_]\w*['"]?/;
const INLINE_SCRIPT = /(^|[\s;&|(])(python3?|py|node)(\.exe)?\s+(-\w+\s+)*(-c|-e|-p|--eval|--print)\b/;
const DELETE = /(^|[\s;&|(])(rm|Remove-Item)(?=\s|$)/;
const CD = /(^|[\s;&|(])(cd|Set-Location|pushd|Push-Location)(?=\s|$)/;

/** Each delete segment: from `rm`/`Remove-Item` to the next command separator. */
function deleteSegments(text) {
  return [...text.matchAll(new RegExp(DELETE.source, 'g'))].map(
    (match) => text.slice(match.index + match[0].length).split(/;|&&|\|\||\||\n/)[0],
  );
}

function stuckShape(text) {
  if (HEREDOC.test(text)) return 'a heredoc';
  if (INLINE_SCRIPT.test(text) && text.includes('\n')) return 'a multi-line inline script';
  if (!DELETE.test(text)) return null;
  if (CD.test(text)) return 'a delete combined with a directory change';
  if (deleteSegments(text).some((s) => /[*?$]/.test(s))) return 'a delete with a glob or a variable';
  return null;
}

/** Claude Code only: the shell shapes it cannot parse wait for a person's "Yes". */
function stuckPrompts(call) {
  const found = stuckShape(call.command);
  if (!found) return null;
  return (
    `This command has ${found}, which stops the run for a person's approval. ` +
    'Edit files with the Edit or Write tool. Put a script or a message body in a file ' +
    'under `.tmp/` and pass the file (`node .tmp/x.mjs`, `git commit -F`, `gh ... --body-file`). ' +
    'Delete one plain absolute path per command, with no `cd`, glob or variable.'
  );
}

const RULES = { workflowFiles, gitCheck, bossmanStart, gitStash, tscBuildMode, stuckPrompts };

/** The one decision: the first refusal among the named rules, or null to allow the call. */
export function decide(call, names) {
  for (const name of names) {
    const reason = RULES[name](call);
    if (reason) return reason;
  }
  return null;
}
