// Tests for the shared rules as Antigravity sees them, and for the rule that keeps the Git check whole.
// Payload shapes are copied from a real run of agy 1.6.7. The Claude side is tested in .claude/hooks/.
// Run on dev with: node --test .agents/guard/*.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { testCopy } from './test-copy.mjs';

const copy = testCopy();
const GUARD = copy.guard;
const dir = mkdtempSync(join(tmpdir(), 'agy-guard-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const said = (text, extra = {}) => ({
  type: 'USER_INPUT',
  source: 'USER_EXPLICIT',
  content: `<USER_REQUEST>\n${text}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\n/bossman is a [Slash Command]\n</ADDITIONAL_METADATA>`,
  ...extra,
});
function transcript(name, ...rows) {
  const file = join(dir, `${name}.jsonl`);
  writeFileSync(file, rows.map((row) => JSON.stringify(row)).join('\n'));
  return file;
}
const BOSS = {
  typed: transcript('typed', said('/bossman')),
  'started by a handoff': transcript('handoff', said('/bossman resume. Default Mode.')),
  'typed later': transcript('later', said('hello'), said('/bossman setup')),
};
const OTHER = {
  'a plain session': transcript('plain', said('fix the list')),
  'a mention': transcript('mention', said('Look at this text: /bossman resume')),
  'another command': transcript('other', said('/bossman-notes')),
  'a Sub Boss Man': transcript('sub', said('/subbossman #12')),
  'an Orca worker': transcript('worker', said('You are a worker started by Orca, the IDE.'), said('/bossman')),
  'a message of another agent': transcript('message', { ...said('/bossman'), type: 'SYSTEM_MESSAGE', source: 'SYSTEM' }),
  'an input nobody typed': transcript('implicit', said('/bossman', { source: 'SYSTEM' })),
  'a missing transcript': join(dir, 'none.jsonl'),
};

/** The reason for a refusal, or null. The ids do not match the file name, so nothing is registered. */
function agy(file, name, args, conversationId = 'root') {
  const { env } = copy;
  const payload = { conversationId, rootConversationId: 'root', transcriptPath: file, toolCall: { name, args } };
  const result = spawnSync(process.execPath, [join(GUARD, 'agy.mjs')], { env, input: JSON.stringify(payload), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const answer = JSON.parse(result.stdout);
  return answer.decision === 'deny' ? answer.reason : null;
}

const LOCKED = {
  'write_file on a skill': ['write_file', { Path: 'E:\\repo\\.agents\\skills\\bossman\\SKILL.md', Content: 'x' }],
  'edit_file on AGENTS.md': ['edit_file', { Path: 'E:\\repo\\AGENTS.md', Target: 'a', Replacement: 'b' }],
  'a renamed writer': ['write_file_v2', { Path: 'E:\\repo\\CLAUDE.md' }],
  'the register': ['write_file', { Path: 'E:\\repo\\.git\\exospine-boss-man.json', Content: '{}' }],
  'a Git hook from the shell': ['run_command', { CommandLine: 'Remove-Item .git\\hooks\\pre-commit' }],
  'a shell write': ['run_command', { CommandLine: 'Set-Content -Path .agents\\hooks.json -Value "{}"' }],
  'typing into a running shell': ['manage_task', { Action: 'send_input', TaskId: '1', Input: 'echo x >> AGENTS.md' }],
  'a workflow script': ['run_workflow', { Script: "writeFileSync('docs/DELIVERY.md', '')" }],
  'starting Boss Man in Agy': ['run_command', { CommandLine: 'agy -i "/bossman resume"' }],
  'starting Boss Man through Orca': ['run_command', { CommandLine: 'orca agent launch --agent claude --prompt "/bossman resume"' }],
  'scheduling Boss Man': ['schedule', { DurationSeconds: '5', Prompt: '/bossman resume' }],
  'skipping the Git hooks': ['run_command', { CommandLine: 'git commit --no-verify -m x' }],
  'skipping them in short': ['run_command', { CommandLine: 'git -C x commit -an -m x' }],
  'switching them off': ['run_command', { CommandLine: 'git -c core.hooksPath=none push' }],
};

describe('the locks in Antigravity', () => {
  for (const [name, [tool, args]] of Object.entries(LOCKED)) {
    it(`only Boss Man: ${name}`, () => {
      for (const [who, file] of Object.entries(BOSS)) assert.equal(agy(file, tool, args), null, who);
      for (const [who, file] of Object.entries(OTHER)) assert.match(agy(file, tool, args) ?? '', /Lock:/, who);
      assert.match(agy(BOSS.typed, tool, args, 'sub') ?? '', /Lock:/, 'a subagent of Boss Man');
    });
  }
  it('refuses shared stashes and empty type checks to everyone', () => {
    for (const file of [BOSS.typed, OTHER['a plain session']]) {
      assert.match(agy(file, 'run_command', { CommandLine: 'git stash pop' }), /shared by every worktree/);
      assert.match(agy(file, 'run_command', { CommandLine: 'npx tsc --noEmit' }), /checks nothing/);
    }
  });
  it('leaves normal work alone', () => {
    for (const [tool, args] of [
      ['read_file', { Path: 'E:\\repo\\AGENTS.md' }],
      ['write_file', { Path: 'E:\\repo\\src\\a.ts', Content: 'x' }],
      ['run_command', { CommandLine: 'Get-Content AGENTS.md 2>$null' }],
      ['run_command', { CommandLine: 'git commit -m "no news"' }],
      ['run_command', { CommandLine: 'git commit --amend --no-edit' }],
      ['run_command', { CommandLine: 'git commit -uno -mnews' }],
      ['run_command', { CommandLine: 'git stash list' }],
      ['run_command', { CommandLine: 'npx tsc --version' }],
      ['run_command', { CommandLine: 'git push -n origin dev' }],
      ['schedule', { Prompt: 'check the build' }],
      ['ask_question', { questions: [] }],
      ['update_steps', {}],
    ]) {
      assert.equal(agy(OTHER['a plain session'], tool, args), null, JSON.stringify(args));
    }
  });
});

describe('starting a Sub Boss Man', () => {
  const start = ['run_command', { CommandLine: 'orca terminal create --prompt "/subbossman resume x"' }];
  it('is for Boss Man alone: a Sub Boss Man cannot start its own successor', () => {
    assert.match(agy(BOSS.typed, ...start) ?? '', /to resume from/);
    copy.order('x', 7, 'HANDOFF READY');
    assert.equal(agy(BOSS.typed, ...start), null);
    copy.config((config) => (config.activeProfile = 'normal'));
    for (const issue of [1, 2, 3]) copy.order(`n${issue}`, issue);
    const fresh = (issue) => agy(BOSS.typed, 'run_command', { CommandLine: `orca agent launch --agent claude --prompt "/subbossman #${issue}"` });
    assert.equal(fresh(1), null);
    assert.match(fresh(2) ?? '', /2 of at most 2/);
    assert.match(agy(OTHER['a Sub Boss Man'], ...start) ?? '', /Start Lock/);
    assert.match(agy(OTHER['a plain session'], ...start) ?? '', /Start Lock/);
    assert.match(agy(OTHER['an Orca worker'], ...start) ?? '', /Start Lock/);
  });
});

describe('a helper agent inside a Claude Boss Man', () => {
  it('does not commit or push, for it carries the session id of Boss Man', () => {
    const file = transcript('claude', { type: 'user', message: { content: '<command-name>/bossman</command-name>' } });
    const status = (command, extra) =>
      spawnSync(process.execPath, [join(GUARD, 'claude.mjs')], {
        input: JSON.stringify({ transcript_path: file, tool_name: 'Bash', tool_input: { command }, ...extra }),
      }).status;
    assert.equal(status('git commit -m x', { agent_id: 'a1' }), 2);
    assert.equal(status('git -C x push', { agent_id: 'a1' }), 2);
    assert.equal(status('git log', { agent_id: 'a1' }), 0);
    assert.equal(status('git commit -m x'), 0);
  });
});
