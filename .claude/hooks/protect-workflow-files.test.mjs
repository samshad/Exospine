// Tests for the workflow file lock in .agents/guard/claude.mjs
// Run on dev with: node --test .claude/hooks/protect-workflow-files.test.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = join(dirname(fileURLToPath(import.meta.url)), '../../.agents/guard/claude.mjs');

function runHook(payload, extraEnv = {}) {
  return new Promise((resolve) => {
    const env = { ...process.env, ...extraEnv };
    delete env.EXOSPINE_WORKFLOW_OWNER;
    if (extraEnv.EXOSPINE_WORKFLOW_OWNER !== undefined) {
      env.EXOSPINE_WORKFLOW_OWNER = extraEnv.EXOSPINE_WORKFLOW_OWNER;
    }
    const child = spawn(process.execPath, [HOOK], { env });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (err += chunk));
    child.on('close', (code) => resolve({ code, out, err }));
    child.stdin.end(JSON.stringify(payload));
  });
}

describe('workflow file lock in Claude Code', () => {
  it('blocks Edit/Write/MultiEdit on protected workflow paths', async () => {
    for (const path of [
      'E:\\repo\\AGENTS.md',
      'CLAUDE.md',
      'skills-lock.json',
      'E:/repo/.agents/workflow.config.json',
      '.agents/skills/bossman/SKILL.md',
      '.claude/settings.json',
      '.agents/hooks/session-notices.mjs',
      'docs/DELIVERY.md',
      'docs/agents/orchestration.md',
      'docs/release-checklist.md',
      'scripts/check-app-only.mjs',
      'scripts/check-trailers.mjs',
      'scripts/check-domain-contract-map.mjs',
      'scripts/worktree.ps1',
      'scripts/context-size-hook.test.mjs',
    ]) {
      const res = await runHook({ tool_name: 'Edit', tool_input: { file_path: path } });
      assert.equal(res.code, 2, `expected block for ${path}`);
      assert.match(res.err, /Workflow Governance Lock/);
    }
  });

  it('allows Edit/Write on normal app and spec files', async () => {
    for (const path of [
      'src/domain/money/format.ts',
      'docs/specs/loan-interest-build-plan.md',
      'docs/ROADMAP.md',
      'docs/adr/0060-loan-interest.md',
      'GLOSSARY.md',
      '.tmp/boss-man/state.md',
    ]) {
      const res = await runHook({ tool_name: 'Write', tool_input: { file_path: path } });
      assert.equal(res.code, 0, `expected allow for ${path}`);
      assert.equal(res.err, '');
    }
  });

  it('blocks Bash/PowerShell commands that write or delete protected paths', async () => {
    for (const command of [
      'echo "hack" >> AGENTS.md',
      'rm -f .agents/workflow.config.json',
      'Set-Content -Path .claude\\settings.json -Value "{}"',
      'git rm docs/DELIVERY.md',
      'mv scripts/worktree.ps1 scripts/old.ps1',
    ]) {
      const res = await runHook({ tool_name: 'Bash', tool_input: { command } });
      assert.equal(res.code, 2, `expected block for: ${command}`);
      assert.match(res.err, /Workflow Governance Lock/);
    }
  });

  it('allows read-only Bash/PowerShell commands referencing protected paths', async () => {
    for (const command of [
      'cat AGENTS.md',
      'node scripts/check-trailers.mjs',
      'node --test scripts/context-size-hook.test.mjs',
      'git diff docs/DELIVERY.md',
    ]) {
      const res = await runHook({ tool_name: 'Bash', tool_input: { command } });
      assert.equal(res.code, 0, `expected allow for: ${command}`);
    }
  });

  it('allows edits when EXOSPINE_WORKFLOW_OWNER=1 is set', async () => {
    const res = await runHook(
      { tool_name: 'Edit', tool_input: { file_path: 'AGENTS.md' } },
      { EXOSPINE_WORKFLOW_OWNER: '1' },
    );
    assert.equal(res.code, 0);
  });
});
