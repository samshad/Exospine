// Tests for .claude/hooks/context-size.mjs, run with `node --test scripts`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '.claude',
  'hooks',
  'context-size.mjs',
);

let root;
let main;
let sub;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'context-size-'));
  main = join(root, 's1.jsonl');
  mkdirSync(join(root, 's1', 'subagents'), { recursive: true });
  sub = join(root, 's1', 'subagents', 'agent-a1.jsonl');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** One model reply of `thousands` k tokens, split over the three input counts. */
function reply(thousands, extra = {}) {
  const usage = {
    input_tokens: 1000,
    cache_read_input_tokens: (thousands - 2) * 1000,
    cache_creation_input_tokens: 1000,
  };
  return `${JSON.stringify({ type: 'assistant', message: { usage }, ...extra })}\n`;
}

function runRaw(input) {
  return new Promise((resolve) => {
    const env = { ...process.env, CLAUDE_PROJECT_DIR: root };
    const child = spawn(process.execPath, [HOOK], { env });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (err += chunk));
    child.on('close', (code) => resolve({ code, out, err }));
    child.stdin.end(input);
  });
}

/** The line the agent reads, or '' when the hook says nothing. It always exits 0. */
async function told(extra = {}) {
  const result = await runRaw(
    JSON.stringify({ session_id: 's1', transcript_path: main, cwd: root, ...extra }),
  );
  assert.equal(result.code, 0);
  assert.equal(result.err, '');
  return result.out ? JSON.parse(result.out).hookSpecificOutput.additionalContext : '';
}

describe('context-size hook', () => {
  it('tells a main session its size at each step, once per step', async () => {
    const said = [];
    for (const size of [119, 121, 149, 152, 179, 181, 199, 200, 229, 231, 250, 305]) {
      writeFileSync(main, reply(size));
      said.push((await told()).match(/\d+k/)?.[0] ?? '');
    }
    assert.deepEqual(said, [
      '',
      '121k',
      '',
      '152k',
      '',
      '181k',
      '',
      '200k',
      '',
      '231k',
      '250k',
      '305k',
    ]);
  });

  it('points to the limit in the brief', async () => {
    writeFileSync(main, reply(183));
    assert.equal(
      await told(),
      'Measured context size: 183k tokens. Follow the limit in your brief.',
    );
  });

  it('speaks once when several tool calls end together', async () => {
    writeFileSync(main, reply(155));
    const lines = await Promise.all([told(), told(), told(), told()]);
    assert.equal(lines.filter(Boolean).length, 1);
  });

  it('measures a subagent from its own transcript, apart from the main session', async () => {
    writeFileSync(main, reply(240));
    writeFileSync(sub, reply(125, { isSidechain: true }));
    assert.match(await told({ agent_id: 'a1' }), /125k/);
    assert.equal(await told({ agent_id: 'a1' }), '');
    assert.match(await told(), /240k/);
  });

  it('says nothing for a subagent with no transcript of its own', async () => {
    writeFileSync(main, reply(240));
    assert.equal(await told({ agent_id: 'gone' }), '');
  });

  it('starts again after the context was compacted', async () => {
    for (const [size, expected] of [
      [155, /155k/],
      [40, /^$/],
      [156, /156k/],
    ]) {
      writeFileSync(main, reply(size));
      assert.match(await told(), expected);
    }
  });

  it('finds the last reply behind a broken line and a large tool result', async () => {
    const result = `${JSON.stringify({ type: 'user', text: 'x'.repeat(600_000) })}\n`;
    writeFileSync(main, `${reply(130)}${reply(160)}${result}{"type":"assistant","usage"`);
    assert.match(await told(), /160k/);
  });

  it('says nothing for a broken, empty or missing transcript, and for bad input', async () => {
    writeFileSync(main, '{"usage" broken\nnot json\n');
    assert.equal(await told(), '');
    writeFileSync(main, '');
    assert.equal(await told(), '');
    assert.equal(await told({ transcript_path: join(root, 'none.jsonl') }), '');
    for (const input of ['', 'not json', '{}']) {
      assert.deepEqual(await runRaw(input), { code: 0, out: '', err: '' });
    }
  });
});
