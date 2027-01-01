// Tests for the Boss Man register and the Git check, in a throwaway repo with real commits and pushes.
// Run on dev with: node --test .agents/guard/*.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = mkdtempSync(join(tmpdir(), 'git-check-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const repo = join(dir, 'repo');
const tree = join(dir, 'tree');

const BASE = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !/^(CLAUDE|ANTIGRAVITY|AI_AGENT|OPENCODE|GIT_|EXOSPINE_|ORCA_TERMINAL)/i.test(name),
  ),
);
const OWNER = {};
const BOSS = { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'boss-1' };
const AGY_BOSS = { ANTIGRAVITY_AGENT: '1', ANTIGRAVITY_CONVERSATION_ID: 'agy-boss-1' };
const LEAD = { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'lead-1' };

function run(who, command, args, { cwd = repo, input } = {}) {
  const options = { cwd, input, encoding: 'utf8', env: { ...BASE, ...who } };
  const { status, stdout, stderr } = spawnSync(command, args, options);
  return { ok: status === 0, out: `${stdout}${stderr}`.trim() };
}
const git = (who, ...args) => run(who, 'git', args);
function must(result) {
  assert.ok(result.ok, result.out);
  return result.out;
}
function refused(result) {
  assert.ok(!result.ok, 'expected a refusal');
  assert.match(result.out, /Workflow Governance Lock/);
}
function change(file, cwd = repo) {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  appendFileSync(join(cwd, file), 'x\n');
  must(run(OWNER, 'git', ['add', file], { cwd }));
}
const commit = (who, cwd = repo) => run(who, 'git', ['commit', '-q', '-m', 'test'], { cwd });
const reset = () => must(git(OWNER, 'reset', '-q', '--hard', 'origin/dev'));

const transcript = (name, row) => {
  const file = join(dir, `${name}.jsonl`);
  writeFileSync(file, JSON.stringify(row));
  return file;
};
const prompt = (content) => ({ type: 'user', message: { role: 'user', content } });
const BOSS_FILE = transcript('boss-1', prompt('<command-name>/bossman</command-name>'));
const LEAD_FILE = transcript('lead-1', prompt('how does /bossman work?'));
/** One shell call as the tool's hook sees it. */
const hook = (payload) =>
  must(run(OWNER, process.execPath, ['.agents/guard/claude.mjs'], { input: JSON.stringify(payload) }));
const claudeShell = (session_id, transcript_path, extra) =>
  hook({ session_id, transcript_path, tool_name: 'Bash', tool_input: { command: 'git status' }, ...extra });

before(() => {
  must(run(OWNER, 'git', ['init', '-q', '--bare', 'origin.git'], { cwd: dir }));
  must(run(OWNER, 'git', ['init', '-q', '-b', 'dev', 'repo'], { cwd: dir }));
  for (const [key, value] of Object.entries({ 'user.name': 'T', 'user.email': 't@example.com', 'commit.gpgsign': 'false', 'core.autocrlf': 'false' })) {
    must(git(OWNER, 'config', key, value));
  }
  must(git(OWNER, 'remote', 'add', 'origin', join(dir, 'origin.git')));
  cpSync(join(ROOT, '.agents/guard'), join(repo, '.agents/guard'), { recursive: true });
  // A hook the clone already had must keep working.
  writeFileSync(join(repo, '.git/hooks/pre-push'), '#!/bin/sh\ngrep -q refs/heads/forbidden && { echo old-hook; exit 1; }\nexit 0\n', { mode: 0o755 });
  const install = () => must(run(OWNER, process.execPath, ['.agents/guard/install-git-hooks.mjs']));
  install();
  install();
  change('AGENTS.md');
  must(git(OWNER, 'add', '-A'));
  must(commit(OWNER));
  must(git(OWNER, 'push', '-q', 'origin', 'dev'));
  must(git(OWNER, 'worktree', 'add', '-q', '-b', 'spec/x', tree));
  claudeShell('boss-1', BOSS_FILE);
  claudeShell('lead-1', LEAD_FILE);
  const agyFile = transcript('agy-boss-1', { type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '<USER_REQUEST>\n/bossman resume\n</USER_REQUEST>' });
  hook({ conversationId: 'agy-boss-1', rootConversationId: 'agy-boss-1', transcriptPath: agyFile, toolCall: { name: 'run_command', args: { CommandLine: 'git status' } } });
});

describe('Git check at commit', () => {
  const MAY = { 'the Owner': OWNER, 'Boss Man in Claude': BOSS, 'Boss Man in Agy': AGY_BOSS, 'the spare key': { ...LEAD, EXOSPINE_WORKFLOW_OWNER: '1' } };
  const MAY_NOT = {
    'a Lead': LEAD,
    'an unknown session': { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'nobody' },
    'an agent of a tool without a session id': { AI_AGENT: 'new-tool' },
    'Agy started inside Boss Man': { ...BOSS, ANTIGRAVITY_CONVERSATION_ID: 'child' },
    'Claude started inside an Agy Boss Man': { ...AGY_BOSS, CLAUDE_CODE_SESSION_ID: 'child' },
  };
  for (const [name, who] of Object.entries(MAY)) {
    it(`lets ${name} change a workflow file`, () => {
      change('.agents/workflow.config.json');
      must(commit(who));
      reset();
    });
  }
  for (const [name, who] of Object.entries(MAY_NOT)) {
    it(`refuses ${name}`, () => {
      change('docs/DELIVERY.md');
      refused(commit(who));
      reset();
    });
  }
  it('refuses a Lead that deletes or renames a workflow file, also in a worktree', () => {
    must(git(OWNER, 'mv', 'AGENTS.md', 'docs.md'));
    refused(commit(LEAD));
    reset();
    change('.claude/settings.json', tree);
    refused(commit(LEAD, tree));
    must(run(OWNER, 'git', ['reset', '-q', '--hard'], { cwd: tree }));
  });
  it('lets a Lead commit normal work, in both checkouts', () => {
    change('docs/ROADMAP.md');
    must(commit(LEAD));
    reset();
    change('src/a.ts', tree);
    must(commit(LEAD, tree));
  });
});

describe('Git check at push', () => {
  it('refuses a Lead that pushes a workflow change made around the commit check', () => {
    change('AGENTS.md');
    must(git(LEAD, 'commit', '-q', '--no-verify', '-m', 'around'));
    refused(git(LEAD, 'push', '-q', 'origin', 'dev'));
    must(git(BOSS, 'push', '-q', '--dry-run', 'origin', 'dev'));
    reset();
  });
  it('refuses a Lead that pushes to master, which would be a merge', () => {
    assert.match(git(LEAD, 'push', '-q', 'origin', 'spec/x:master').out, /Merge Lock/);
    assert.ok(!git(OWNER, 'ls-remote', '--exit-code', 'origin', 'refs/heads/master').out.includes(git(OWNER, 'rev-parse', 'spec/x').out.trim()));
  });
  it('lets a Lead sync master into dev, push it, and push a new branch', () => {
    must(git(LEAD, 'merge', '-q', '--no-ff', '-m', 'sync', 'spec/x'));
    must(git(LEAD, 'push', '-q', 'origin', 'dev'));
    must(git(LEAD, 'push', '-q', 'origin', 'spec/x'));
    must(git(LEAD, 'push', '-q', 'origin', '--delete', 'spec/x'));
  });
  it('still runs the hook that was there before', () => {
    const result = git(OWNER, 'push', '-q', 'origin', 'dev:forbidden');
    assert.ok(!result.ok);
    assert.match(result.out, /old-hook/);
  });
});

describe('register', () => {
  const file = join(repo, '.git/exospine-boss-man.json');
  it('holds the two Boss Men and nobody else', () => {
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, 'utf8'))), ['boss-1', 'agy-boss-1']);
  });
  it('does not believe a forged entry', () => {
    const good = readFileSync(file, 'utf8');
    for (const stolen of [LEAD_FILE, BOSS_FILE]) {
      writeFileSync(file, JSON.stringify({ 'lead-1': { transcript: stolen } }));
      change('AGENTS.md');
      refused(commit(LEAD));
      reset();
    }
    writeFileSync(file, good);
  });
  it('does not register a helper agent or a mismatched session', () => {
    claudeShell('boss-2', BOSS_FILE);
    claudeShell('boss-1', BOSS_FILE, { agent_id: 'a1' });
    assert.ok(!('boss-2' in JSON.parse(readFileSync(file, 'utf8'))));
  });
});

describe('a broken guard', () => {
  it('locks nobody out', () => {
    for (const text of ['throw new Error("broken");', null]) {
      const guard = join(repo, '.agents/guard/git-check.mjs');
      if (text) writeFileSync(guard, text);
      else rmSync(guard);
      change('AGENTS.md');
      must(commit(BOSS));
      must(git(OWNER, 'push', '-q', '--dry-run', 'origin', 'dev'));
      reset();
      assert.ok(existsSync(guard));
    }
  });
});
