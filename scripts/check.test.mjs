// Tests for `npm run check` (check.mjs), run with `node --test scripts`. Each test runs
// the real script on a temporary folder whose package.json gives every step a small command.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { LANES } from './check.mjs';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const STEPS = [
  'typecheck',
  'lint',
  'check:sql',
  'check:text-once',
  'check:words',
  'test:scripts',
  'test',
  'dupes',
  'build:strict',
  'format:check',
];
const LONG = { test: 'node long.mjs' };
let root = '';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'exospine-gate-'));
  // A step whose child process writes to `beat` for as long as it lives (30 s at most).
  writeFileSync(
    join(root, 'long.mjs'),
    "import { spawn } from 'node:child_process';\nspawn(process.execPath, ['beat.mjs'], { stdio: 'ignore' });\nconsole.log('long step began');\nsetTimeout(() => {}, 30000);\n",
  );
  writeFileSync(
    join(root, 'beat.mjs'),
    "import { appendFileSync } from 'node:fs';\nsetInterval(() => appendFileSync('beat', '.'), 20);\nsetTimeout(() => process.exit(), 30000);\n",
  );
  // Ends red once the child of the long step is running.
  writeFileSync(
    join(root, 'red.mjs'),
    "import { existsSync } from 'node:fs';\nsetInterval(() => {\n  if (!existsSync('beat')) return;\n  console.log('red words');\n  process.exit(3);\n}, 20);\n",
  );
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** Writes the package.json: every step prints its own name, unless `changed` says otherwise. */
function putSteps(changed = {}) {
  const scripts = Object.fromEntries(STEPS.map((name) => [name, `echo ran-${name}`]));
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ scripts: { ...scripts, ...changed } }),
  );
}

function run(...options) {
  const args = [join(SCRIPTS, 'check.mjs'), root, ...options];
  const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
  return { code: result.status, out: result.stdout + result.stderr };
}

/** The result column of the table at the end. */
function resultOf(out, name) {
  const line = out.split('\n').findLast((row) => row.startsWith(`${name} `));
  return line?.slice(20, 33).trim();
}

async function assertChildGone() {
  const size = statSync(join(root, 'beat')).size;
  await sleep(300);
  assert.equal(statSync(join(root, 'beat')).size, size, 'the child of the long step still runs');
}

describe('check', () => {
  it('holds the ten steps, each a script of package.json, and `check` calls it', () => {
    const { scripts } = JSON.parse(readFileSync(join(SCRIPTS, '..', 'package.json'), 'utf8'));
    assert.deepEqual(Object.values(LANES).flat().sort(), [...STEPS].sort());
    for (const name of STEPS) assert.ok(scripts[name], `package.json has no script ${name}`);
    assert.equal(scripts.check, 'node scripts/check.mjs');
  });

  it('exits 0 when every step is green, and shows each output', () => {
    putSteps();
    const { code, out } = run();
    assert.equal(code, 0, out);
    for (const name of STEPS) {
      assert.match(out, new RegExp(`ran-${name}\\b`));
      assert.equal(resultOf(out, name), 'passed');
    }
  });

  it('runs the light lane alone, and lists only its steps', () => {
    putSteps({ test: 'exit 1' });
    const { code, out } = run('--lane=light');
    assert.equal(code, 0, out);
    assert.match(out, /all steps passed/);
    for (const name of STEPS) {
      assert.equal(resultOf(out, name), name === 'test' ? undefined : 'passed', name);
    }
  });

  it('runs the test lane alone, and gives only `test` the part it was asked for', () => {
    putSteps();
    const { code, out } = run('--lane=test', '--shard=2/6');
    assert.equal(code, 0, out);
    assert.match(out, /ran-test --shard=2\/6/);
    assert.equal(resultOf(out, 'test'), 'passed');
    for (const name of LANES.light) assert.equal(resultOf(out, name), undefined, name);
  });

  it('runs all the tests when the test lane gets no part', () => {
    putSteps();
    const { code, out } = run('--lane=test');
    assert.equal(code, 0, out);
    assert.match(out, /ran-test\b/);
    assert.doesNotMatch(out, /--shard/);
  });

  const WRONG = [
    ['--lane=nope'],
    ['--lane=toString'],
    ['--lane='],
    ['--lane', 'light'],
    ['--nope'],
    ['--shard=1/6'],
    ['--lane=light', '--shard=1/6'],
    ['--lane=test', '--shard=0/6'],
    ['--lane=test', '--shard=7/6'],
    ['--lane=test', '--shard=1'],
    ['--lane=test', '--shard=a/b'],
    ['--lane=test', '--shard=1.5/6'],
    ['--lane=test', '--shard=1/6 && echo more'],
    ['--lane=test', '--shard=1/6\necho more'],
  ];
  for (const options of WRONG) {
    it(`goes red before any step on ${JSON.stringify(options)}`, () => {
      putSteps();
      const { code, out } = run(...options);
      assert.equal(code, 1, out);
      assert.match(out, /^\[check\] [^\n]+\n$/);
      assert.doesNotMatch(out, /: start/);
    });
  }

  it('has every lane in the CI workflow, so none drops out of CI unseen', () => {
    const workflow = readFileSync(join(SCRIPTS, '..', '.github', 'workflows', 'ci.yml'), 'utf8');
    for (const name of Object.keys(LANES)) {
      assert.ok(workflow.includes(`--lane=${name}`), `ci.yml never runs --lane=${name}`);
    }
  });

  it('goes red on one red step and ends the long step of the other lane with its child', async () => {
    putSteps({ ...LONG, lint: 'node red.mjs' });
    const { code, out } = run();
    assert.equal(code, 1, out);
    assert.match(out, /red words[\s\S]*lint: failed \(exit 3\)/);
    assert.equal(resultOf(out, 'typecheck'), 'passed');
    assert.equal(resultOf(out, 'lint'), 'failed');
    assert.equal(resultOf(out, 'test'), 'stopped');
    assert.equal(resultOf(out, 'format:check'), 'not started');
    await assertChildGone();
  });

  it('goes red on a red `test` and ends the long light step beside it with its child', async () => {
    putSteps({ test: 'node red.mjs', lint: LONG.test });
    const { code, out } = run();
    assert.equal(code, 1, out);
    assert.equal(resultOf(out, 'test'), 'failed');
    assert.equal(resultOf(out, 'typecheck'), 'passed');
    assert.equal(resultOf(out, 'lint'), 'stopped');
    for (const name of LANES.light.slice(2)) assert.equal(resultOf(out, name), 'not started');
    await assertChildGone();
  });

  it('ends everything and exits 1 when nobody reads its output any more', async () => {
    // `lint` ends green once the output is closed, so the next print is the one that fails.
    writeFileSync(
      join(root, 'closed.mjs'),
      "import { existsSync } from 'node:fs';\nsetInterval(() => existsSync('closed') && process.exit(), 20);\n",
    );
    putSteps({ ...LONG, lint: 'node closed.mjs' });
    const child = spawn(process.execPath, [join(SCRIPTS, 'check.mjs'), root]);
    let errors = '';
    child.stderr.on('data', (chunk) => (errors += chunk));
    const closed = new Promise((resolve) => child.on('close', resolve));
    while (!existsSync(join(root, 'beat')) && child.exitCode === null) await sleep(20);
    child.stdout.on('close', () => writeFileSync(join(root, 'closed'), ''));
    child.stdout.destroy();
    assert.equal(await closed, 1, errors);
    assert.equal(errors, '');
    await assertChildGone();
  });

  it('goes red when a step cannot start', () => {
    putSteps({ dupes: undefined });
    const { code, out } = run();
    assert.equal(code, 1, out);
    assert.equal(resultOf(out, 'dupes'), 'failed');
    assert.equal(resultOf(out, 'build:strict'), 'not started');
  });

  // Windows has no signal to send from here: `kill` ends the script at once.
  const skip = process.platform === 'win32';
  it('goes red when a signal ends a step', { skip }, () => {
    putSteps({ dupes: 'kill -9 $$' });
    const { code, out } = run();
    assert.equal(code, 1, out);
    assert.equal(resultOf(out, 'dupes'), 'failed');
  });

  it('ends everything on SIGINT and exits 1', { skip }, async () => {
    putSteps(LONG);
    const child = spawn(process.execPath, [join(SCRIPTS, 'check.mjs'), root]);
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    const closed = new Promise((resolve) => child.on('close', resolve));
    while (!existsSync(join(root, 'beat')) && child.exitCode === null) await sleep(20);
    child.kill('SIGINT');
    assert.equal(await closed, 1, out);
    assert.match(out, /long step began/);
    assert.equal(resultOf(out, 'test'), 'stopped');
    await assertChildGone();
  });
});
