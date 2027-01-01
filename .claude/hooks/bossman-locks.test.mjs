// Tests for the two Boss Man locks: protect-workflow-files.mjs and guard-bossman-start.mjs
// Run on dev with: node --test .claude/hooks/bossman-locks.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOKS = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'bossman-locks-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const user = (content, extra = {}) => ({ type: 'user', message: { role: 'user', content }, ...extra });
const command = (args) =>
  `<command-message>bossman</command-message>\n<command-name>/bossman</command-name>\n<command-args>${args}</command-args>`;
const WORKER = 'You are a worker started by Orca, the multi-agent IDE you are running in.';

function session(name, rows) {
  const file = join(dir, `${name}.jsonl`);
  writeFileSync(file, rows.map((row) => JSON.stringify(row)).join('\n'));
  return file;
}

const BOSS = {
  'typed by the Owner': session('typed', [user(command('setup'))]),
  'started by a handoff': session('handoff', [user(command('resume. Default Mode.'))]),
  'typed after other talk': session('later', [user('hello'), user(command(''))]),
  'text blocks': session('blocks', [user([{ type: 'text', text: command('resume') }])]),
};
const OTHER = {
  'an Orca worker': session('worker', [user(WORKER)]),
  'a worker that got /bossman typed in later': session('worker2', [user(WORKER), user(command('resume'))]),
  'a plain session that talks about it': session('talk', [user('how does /bossman work?')]),
  'a quote of the command inside a prompt': session('quote', [user(`look: ${command('setup')}`)]),
  'the command inside a tool result': session('result', [
    user([{ type: 'tool_result', content: command('setup') }]),
  ]),
  'a meta row': session('meta', [user(command('setup'), { isMeta: true })]),
  'a sidechain row': session('side', [user(command('setup'), { isSidechain: true })]),
  'another skill': session('skill', [user(command('x').replaceAll('bossman', 'lead-architect'))]),
  'a broken transcript': (() => {
    const file = join(dir, 'broken.jsonl');
    writeFileSync(file, '{"type":"user" /bossman\n');
    return file;
  })(),
  'a missing transcript': join(dir, 'none.jsonl'),
};

function run(hook, transcript, toolName, toolInput, extra = {}) {
  const env = { ...process.env };
  delete env.EXOSPINE_WORKFLOW_OWNER;
  const payload = { transcript_path: transcript, tool_name: toolName, tool_input: toolInput, ...extra };
  return spawnSync(process.execPath, [join(HOOKS, hook)], {
    env,
    input: JSON.stringify(payload),
    encoding: 'utf8',
  });
}
const protect = (t, name, input, extra) => run('protect-workflow-files.mjs', t, name, input, extra).status;
const guard = (t, cmd, extra) => run('guard-bossman-start.mjs', t, 'Bash', { command: cmd }, extra).status;

const EDIT = { file_path: 'E:\\repo\\.agents\\workflow.config.json' };
const HANDOFF =
  'orca agent launch --environment local --agent claude --model opus --surface terminal --prompt "/bossman resume. Default Mode." --json';

describe('workflow file lock', () => {
  for (const [name, file] of Object.entries(BOSS)) {
    it(`opens for Boss Man: ${name}`, () => {
      assert.equal(protect(file, 'Edit', EDIT), 0);
      assert.equal(protect(file, 'Bash', { command: 'echo x >> AGENTS.md' }), 0);
    });
  }
  for (const [name, file] of Object.entries(OTHER)) {
    it(`stays shut for ${name}`, () => {
      assert.equal(protect(file, 'Edit', EDIT), 2);
      assert.equal(protect(file, 'Bash', { command: 'echo x >> AGENTS.md' }), 2);
    });
  }
  it('stays shut for a helper agent inside Boss Man', () => {
    assert.equal(protect(BOSS['typed by the Owner'], 'Edit', EDIT, { agent_id: 'a1' }), 2);
  });
  it('lets everyone read with harmless redirects', () => {
    for (const cmd of [
      'cat .claude/settings.json 2>&1',
      'ls .agents 2>/dev/null | head',
      'Get-Content AGENTS.md 2>$null',
      'grep -rn x docs/agents/ >/dev/null 2>&1',
    ]) {
      assert.equal(protect(OTHER['an Orca worker'], 'Bash', { command: cmd }), 0, cmd);
    }
  });
  it('still blocks real writes beside a harmless redirect', () => {
    for (const cmd of [
      'echo x > AGENTS.md 2>&1',
      'echo x 2>/dev/null >> .claude/settings.json',
      'rm .agents/hooks.json 2>/dev/null',
      'echo x &> AGENTS.md',
      'echo x > /dev/nullx; echo y > CLAUDE.md',
    ]) {
      assert.equal(protect(OTHER['an Orca worker'], 'Bash', { command: cmd }), 2, cmd);
    }
  });
});

describe('Boss Man start lock', () => {
  const LAUNCHES = [
    HANDOFF,
    `cd "E:/x"; MSYS_NO_PATHCONV=1 ${HANDOFF}`,
    "orca terminal create --title X --command \"claude '/bossman setup'\"",
    'orca terminal send --terminal term_1 --text "/bossman" --enter',
    'claude "/bossman resume"',
    'echo hi && claude --model opus "/bossman. go"',
    'agy -i "//bossman resume"',
  ];
  for (const cmd of LAUNCHES) {
    it(`only Boss Man may run: ${cmd.slice(0, 60)}`, () => {
      for (const [name, file] of Object.entries(BOSS)) assert.equal(guard(file, cmd), 0, name);
      for (const [name, file] of Object.entries(OTHER)) assert.equal(guard(file, cmd), 2, name);
      assert.equal(guard(BOSS['started by a handoff'], cmd, { agent_id: 'a1' }), 2, 'helper agent');
    });
  }
  it('leaves normal Lead commands alone', () => {
    for (const cmd of [
      'cat .agents/skills/bossman/SKILL.md',
      'grep -rn "/bossman" docs',
      'orca orchestration send --to x --body "the /bossman rule is unclear"',
      'orca orchestration worker-start --agent claude --spec-file .tmp/brief.md',
      'orca terminal send --terminal term_1 --text "read .agents/skills/bossman/SKILL.md"',
      'orca terminal create --title "BOSS MAN notes"',
      'git log -- .claude/skills/bossman',
    ]) {
      assert.equal(guard(OTHER['an Orca worker'], cmd), 0, cmd);
    }
  });
});
