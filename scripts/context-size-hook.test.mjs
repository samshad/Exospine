// Tests for the size notices of .agents/hooks/session-notices.mjs, run with `node --test scripts`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '.agents',
  'hooks',
  'session-notices.mjs',
);

const CONFIG = join(dirname(HOOK), '..', 'workflow.config.json');
const LIMITS = JSON.parse(readFileSync(CONFIG, 'utf8')).contextLimits;
const STEPS = LIMITS.warningStepsK;
const { proactiveHandoffK, hardCapK } = LIMITS.bossMan;
const notice = (size) =>
  `Measured context size: ${size}k tokens. Your limits as \`bossMan\`: hand over by ${proactiveHandoffK}k, hard cap ${hardCapK}k.`;
/** A size that crosses the first step, and one that crosses the next. */
const [FIRST, SECOND] = STEPS.map((step) => step + 1);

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
    for (const step of STEPS) {
      writeFileSync(main, reply(step - 1));
      assert.equal(await told(), '');
      writeFileSync(main, reply(step));
      assert.match(await told(), new RegExp(`\\b${step}k\\b`));
      assert.equal(await told(), '');
    }
  });

  it('names the limits of the role', async () => {
    writeFileSync(main, reply(SECOND));
    assert.equal(await told(), notice(SECOND));
  });

  it('speaks once when several tool calls end together', async () => {
    writeFileSync(main, reply(FIRST));
    const lines = await Promise.all([told(), told(), told(), told()]);
    assert.equal(lines.filter(Boolean).length, 1);
  });

  it('measures a subagent from its own transcript, apart from the main session', async () => {
    writeFileSync(main, reply(SECOND));
    writeFileSync(sub, reply(FIRST, { isSidechain: true }));
    assert.match(await told({ agent_id: 'a1' }), new RegExp(`${FIRST}k`));
    assert.equal(await told({ agent_id: 'a1' }), '');
    assert.match(await told(), new RegExp(`${SECOND}k`));
  });

  it('says nothing for a subagent with no transcript of its own', async () => {
    writeFileSync(main, reply(SECOND));
    assert.equal(await told({ agent_id: 'gone' }), '');
  });

  it('starts again after the context was compacted', async () => {
    for (const [size, expected] of [
      [FIRST, new RegExp(`${FIRST}k`)],
      [40, /^$/],
      [FIRST + 1, new RegExp(`${FIRST + 1}k`)],
    ]) {
      writeFileSync(main, reply(size));
      assert.match(await told(), expected);
    }
  });

  it('finds the last reply behind a broken line and a large tool result', async () => {
    const result = `${JSON.stringify({ type: 'user', text: 'x'.repeat(600_000) })}\n`;
    writeFileSync(main, `${reply(FIRST)}${reply(SECOND)}${result}{"type":"assistant","usage"`);
    assert.match(await told(), new RegExp(`${SECOND}k`));
  });

  it('tells an Antigravity session too, in the shape that tool reads', async () => {
    const transcript = join(root, 'agy.jsonl');
    const payload = JSON.stringify({
      conversationId: 'c1',
      rootConversationId: 'c1',
      transcriptPath: transcript,
      hookEventName: 'PreInvocation',
      invocationNum: 1,
    });
    const answer = async (size) => {
      writeFileSync(
        transcript,
        JSON.stringify({ type: 'PLANNER_RESPONSE', input_tokens: size * 1000 }),
      );
      return JSON.parse((await runRaw(payload)).out);
    };
    assert.deepEqual(await answer(STEPS[0] - 1), {});
    const systemMessage = notice(FIRST);
    assert.deepEqual(await answer(FIRST), { injectSteps: [{ systemMessage: { systemMessage } }] });
    assert.deepEqual(await answer(FIRST), {});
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
