// Tests for the blind wall (`blind.mjs`) as Claude Code and Antigravity see it, and for `.agents/contract.mjs`.
// Run on dev with: node --test .agents/guard/*.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { testCopy } from './test-copy.mjs';

const copy = testCopy();
const ROOT = copy.root.replaceAll('\\', '/');
const TREE = `${ROOT}/.worktrees/qa-1`;
for (const top of ['', '.worktrees/qa-1/']) {
  copy.write(`${top}src/domain/a.ts`, 'export const a = 1;\n');
  copy.write(`${top}src/domain/__tests__/a.test.ts`, '');
  copy.write(`${top}docs/plan.md`, '');
}

const user = (content) => JSON.stringify({ type: 'user', message: { content } });
function session(name, ...rows) {
  copy.write(`sessions/${name}.jsonl`, rows.join('\n'));
  return join(copy.root, 'sessions', `${name}.jsonl`);
}
const orca = (role) => session(`orca-${role}`, user('You are a worker started by Orca, the IDE.'), user(`=== TASK ===\nROLE: ${role}\n\nJob.`));
const WRITERS = {
  'started by Orca': orca('test-writer'),
  'on DeepSeek': session('deepseek', user('ROLE: test-writer. Wait for your brief, which comes as the next message.')),
};
const OTHERS = {
  implementer: orca('implementer'),
  specialist: orca('specialist'),
  'QA Lead': orca('lead-qa-verification'),
  'Boss Man': session('boss', user('<command-name>/bossman</command-name>')),
  'plain session': session('plain', user('fix the list')),
};

function claude(file, tool_name, tool_input, cwd = ROOT) {
  const input = JSON.stringify({ tool_name, tool_input, transcript_path: file, session_id: 'none', cwd });
  const { status, stderr } = spawnSync(process.execPath, [join(copy.guard, 'claude.mjs')], { env: copy.env, input, encoding: 'utf8' });
  assert.ok(status === 2 || stderr === '', stderr);
  return status === 2 ? stderr : null;
}
function agy(file, name, args) {
  const payload = { conversationId: 'root', rootConversationId: 'root', transcriptPath: file, toolCall: { name, args } };
  const input = JSON.stringify(payload);
  const { stdout, stderr } = spawnSync(process.execPath, [join(copy.guard, 'agy.mjs')], { env: copy.env, input, encoding: 'utf8' });
  assert.equal(stderr, '');
  return JSON.parse(stdout).reason ?? null;
}
const bash = (command, cwd) => ['Bash', { command }, cwd];
const grep = (input) => ['Grep', { output_mode: 'content', pattern: 'total', ...input }];

const REFUSED = {
  'Read on app code': ['Read', { file_path: `${ROOT}/src/domain/a.ts` }],
  'Read in a worktree, as Windows writes it': ['Read', { file_path: `${TREE}/src/domain/a.ts`.replaceAll('/', '\\') }],
  'Grep with lines': grep({ path: 'src/domain' }),
  'Grep with lines and no path': grep({}),
  'Grep for exports with what follows': grep({ path: 'src', pattern: '^export', '-A': 5 }),
  'the code graph': ['mcp__spannercg__spannercg_explore', { query: 'total' }],
  'the code graph in the shell': bash('spannercg explore "total"'),
  cat: bash('cat src/domain/a.ts'),
  'the first lines': bash(`sed -n '1,40p' "${TREE}/src/domain/a.ts"`),
  'head with a number': bash('head -n 20 src/domain/a.ts | cut -c1-80'),
  'inside the folder': bash('cd src/domain && tail -5 a.ts'),
  'a folder in the worktree': bash('awk "{print}" a.ts', `${TREE}/src/domain`),
  'a variable for the worktree': bash(`W="${TREE}"; cat $W/src/domain/a.ts`),
  'an unknown variable': bash('cat "$W/src/domain/a.ts"'),
  'a variable for the file': bash('f=src/domain/a.ts; cat $f'),
  'a loop': bash('for f in src/domain/a.ts src/domain/b.ts; do head -30 "$f"; done'),
  'a pipe into xargs': bash('grep -rl total src/domain | xargs cat'),
  'find with cat': bash("find src/domain -name '*.ts' -exec cat {} +"),
  'input from a file': bash('cat < src/domain/a.ts'),
  'grep with lines': bash('grep -n total src/domain/a.ts'),
  'grep through the project': bash('grep -rn total .'),
  'rg without a path': bash('rg total'),
  'exports with what follows': bash("grep -A 10 '^export' src/domain/a.ts"),
  'exports or something else': bash("grep -E '^export|return' src/domain/a.ts"),
  'all but the exports': bash("grep -v '^export' src/domain/a.ts"),
  'git grep': bash('git grep -n total'),
  'git grep in a folder': bash('git grep -n total -- src/domain'),
  'a file of a commit': bash('git show origin/pre-release:src/domain/a.ts'),
  'a whole commit': bash('git show abc1234'),
  'a diff of branches': bash('git diff origin/pre-release...spec/x'),
  'a diff of app code': bash(`git -C "${TREE}" diff HEAD~1 -- src/domain/a.ts`),
  'the log with patches': bash('git log -p -3'),
  'the log of some lines': bash('git log -L 1,20:src/domain/a.ts'),
  'git blame': bash('git blame src/domain/a.ts'),
  'git cat-file': bash('git cat-file -p HEAD:src/domain/a.ts'),
};
const ALLOWED = {
  'Read on a test': ['Read', { file_path: `${ROOT}/src/domain/__tests__/a.test.ts` }],
  'Read on a test helper': ['Read', { file_path: `${TREE}/src/db/testing/bin-fixture.ts` }],
  'Read on src/test': ['Read', { file_path: `${TREE}/src/test/setup.ts` }],
  'Read on the tables': ['Read', { file_path: `${TREE}/src/db/schema/0320-budgets.ts` }],
  'Read on a document': ['Read', { file_path: `${ROOT}/docs/plan.md` }],
  'Read outside the project': ['Read', { file_path: 'C:/other/src/a.ts' }],
  'Grep for files': ['Grep', { pattern: 'total', path: 'src' }],
  'Grep for a count': grep({ path: 'src', output_mode: 'count' }),
  'Grep for exports': grep({ path: 'src', pattern: '^export' }),
  'Grep in tests': grep({ path: 'src', glob: '**/*.test.ts' }),
  'grep for exports': bash("grep -n '^export' src/domain/a.ts"),
  'grep for some exports': bash("grep -rhE '^export (function|type) ' src/domain"),
  'grep for files': bash('grep -rln total src/domain'),
  'grep in tests': bash("grep -rn total src --include='*.test.ts'"),
  'grep for a path in a test': bash('grep -n "src/domain/a.ts" src/domain/__tests__/a.test.ts'),
  'grep in the documents': bash('grep -rn total docs'),
  'grep in a pipe': bash('npm run typecheck 2>&1 | grep -n "src/domain" | head -20'),
  'sed on a test, inside the folder': bash("sed -n '1,40p' __tests__/a.test.ts", `${TREE}/src/domain`),
  'a log file': bash('npx eslint src/domain/__tests__ > .tmp/lint.log; tail -20 .tmp/lint.log'),
  'ls and wc': bash('ls src/domain; wc -l src/domain/a.ts'),
  'the contract': bash(`node "${ROOT}/.agents/contract.mjs" src/domain/a.ts`),
  'the checks': bash('npx eslint src/domain/a.ts && npx prettier --check src/domain/a.ts'),
  'git status, add and commit': bash('git status --short; git add src/domain/__tests__; git commit -F .tmp/message.txt'),
  'the files of a commit': bash('git show --stat abc1234; git diff --name-only origin/pre-release'),
  'the tests of a commit': bash("git show HEAD -- '*.test.ts*'"),
  'a test of a commit': bash('git show HEAD:src/domain/__tests__/a.test.ts'),
  'a document of a branch': bash('git show origin/dev:docs/plan.md'),
  'its own open work': bash('git diff; git diff --cached; git diff HEAD'),
  'the log': bash('git log --oneline -5 -- src/domain/a.ts'),
  'git grep in the documents': bash('git grep -n total docs'),
};

describe('the blind wall in Claude Code', () => {
  for (const [name, [tool, input, cwd]] of Object.entries(REFUSED)) {
    it(`refuses a test-writer, and nobody else: ${name}`, () => {
      for (const [who, file] of Object.entries(WRITERS)) assert.match(claude(file, tool, input, cwd) ?? '', /Blind Wall:/, who);
      for (const [who, file] of Object.entries(OTHERS)) assert.equal(claude(file, tool, input, cwd), null, who);
    });
  }
  for (const [name, [tool, input, cwd]] of Object.entries(ALLOWED)) {
    it(`lets a test-writer: ${name}`, () => assert.equal(claude(WRITERS['on DeepSeek'], tool, input, cwd), null));
  }
});

describe('the blind wall in Antigravity', () => {
  const said = (text) => JSON.stringify({ type: 'USER_INPUT', source: 'USER_EXPLICIT', content: `<USER_REQUEST>\n${text}\n</USER_REQUEST>` });
  const writer = session('agy-writer', said('You are a worker started by Orca, the IDE.'), said('=== TASK ===\nROLE: test-writer\n'));
  const builder = session('agy-builder', said('You are a worker started by Orca, the IDE.'), said('=== TASK ===\nROLE: implementer\n'));
  const code = `${TREE}/src/domain/a.ts`.replaceAll('/', '\\');
  for (const [name, args] of [
    ['read_file', { Path: code }],
    ['run_command', { CommandLine: `Get-Content ${code} -TotalCount 40`, Cwd: ROOT }],
    ['run_command', { CommandLine: 'Select-String -Path src\\domain\\a.ts -Pattern total', Cwd: TREE }],
    ['run_command', { CommandLine: 'Get-ChildItem src -Recurse | Select-String total', Cwd: TREE }],
    ['call_mcp_tool', { ServerName: 'spannercg', ToolName: 'spannercg_explore', Arguments: { query: 'total' } }],
  ]) {
    it(`refuses ${name} ${args.CommandLine ?? ''}`, () => {
      assert.match(agy(writer, name, args) ?? '', /Blind Wall:/);
      assert.equal(agy(builder, name, args), null);
    });
  }
  it('leaves tests and documents open', () => {
    assert.equal(agy(writer, 'read_file', { Path: `${TREE}/src/domain/__tests__/a.test.ts` }), null);
    assert.equal(agy(writer, 'run_command', { CommandLine: 'Get-Content docs\\plan.md -TotalCount 40', Cwd: TREE }), null);
    assert.equal(agy(writer, 'run_command', { CommandLine: 'Get-ChildItem src', Cwd: TREE }), null);
  });
});

describe('.agents/contract.mjs', () => {
  const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../contract.mjs');
  it('prints exported types and signatures, no body', () => {
    copy.write(
      'contract.ts',
      `export interface Row {\n  readonly id: string;\n}\nfunction secret(): number {\n  return 41;\n}\n` +
        `export function total(rows: readonly Row[]): number {\n  return rows.length + secret();\n}\n` +
        `export const twice = (n: number): number => n * 2;\n`,
    );
    const { stdout, status } = spawnSync(process.execPath, [SCRIPT, join(copy.root, 'contract.ts')], { encoding: 'utf8' });
    assert.equal(status, 0);
    assert.match(stdout, /readonly id: string;/);
    assert.match(stdout, /function total\(rows: readonly Row\[\]\): number;/);
    assert.match(stdout, /const twice: \(n: number\) => number;/);
    assert.doesNotMatch(stdout, /return|secret|\* 2/);
  });
});
