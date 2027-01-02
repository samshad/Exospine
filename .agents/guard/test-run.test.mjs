// Tests for the hard stops on live agents and for the runner of every test command.
// Run on dev with: node --test .agents/guard/test-run.test.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { testSettings, waitForPlace } from '../test-run.mjs';
import { startRefusal } from './capacity.mjs';
import { testCopy } from './test-copy.mjs';
import { testRunOf } from './tests.mjs';

const copy = testCopy();
cpSync(fileURLToPath(new URL('../test-run.mjs', import.meta.url)), join(copy.root, '.agents', 'test-run.mjs'));
copy.config((config) => {
  config.testing = { maxFullRuns: 2, vitestMaxWorkers: 3, browserMaxWorkers: 2 };
  config.activeProfile = 'normal';
  Object.assign(config.profiles.normal, { maxConcurrentLeads: 2, maxTotalWorkers: 2 });
});
const dir = mkdtempSync(join(tmpdir(), 'test-run-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const many = (role, count, startedBy = 't') => Array.from({ length: count }, () => ({ role, startedBy }));

describe('the hard stops', () => {
  const config = { activeProfile: 'a', profiles: { a: { maxConcurrentLeads: 5, maxLeadsPerSubBossman: 2, maxTotalWorkers: 15 } } };
  const refusal = (role, live) => startRefusal({ role, tabs: ['me'] }, 1, () => live, config);
  it('count all Workers of this PC for a Lead, helpers of every kind', () => {
    assert.equal(refusal('lead', [...many('worker', 10), ...many('explorer', 4), ...many('lead', 5)]), null);
    assert.match(refusal('lead', [...many('worker', 10), ...many('explorer', 5)]), /allows 15 Workers.*15 run now/);
  });
  it('count all Leads of this PC for Boss Man and for a Sub Boss Man', () => {
    for (const role of ['bossMan', 'subBossMan']) {
      assert.equal(refusal(role, many('lead', 4)), null);
      assert.match(refusal(role, many('lead', 5)), /allows 5 Leads at a time/);
    }
  });
  it('work in a real call, and leave the empty OPENBOT tab alone', () => {
    const save = (name, row) => {
      writeFileSync(join(dir, name), JSON.stringify(row));
      return join(dir, name);
    };
    const boss = save('boss.jsonl', { type: 'user', message: { content: '<command-name>/bossman</command-name>' } });
    const reason = (command) => {
      const input = JSON.stringify({ transcript_path: boss, cwd: dir, tool_name: 'Bash', tool_input: { command } });
      return spawnSync(process.execPath, [join(copy.guard, 'claude.mjs')], { input, env: copy.env, encoding: 'utf8' }).stderr;
    };
    copy.live(many('lead', 2));
    assert.match(reason('orca orchestration worker-start --agent claude --spec "ROLE: lead-architect"'), /Cap Lock/);
    assert.equal(reason('orca terminal create --title OPENBOT --agent claude'), '');
    copy.live(many('lead', 1));
    assert.equal(reason('orca orchestration worker-start --agent claude --spec "ROLE: lead-architect"'), '');
    for (const command of ['cd x && npm run check', 'VITEST_MAX_WORKERS=4 npx vitest run src/a.test.ts', 'npm test']) {
      assert.match(reason(command), /Test Run Lock.*test-run\.mjs/, command);
    }
    for (const command of ['node "E:/x/.agents/test-run.mjs" npm run check', 'npm run typecheck', 'git commit -m "npm run check"', 'grep vitest a.txt']) {
      assert.equal(reason(command), '', command);
    }
  });
});

describe('which command runs tests', () => {
  for (const [text, expected] of [
    ['npm run check', true],
    ['npm --prefix ../a run check', true],
    ['npm test', true],
    ['npm run test', true],
    ['npm test -- src/a.test.ts', false],
    ['npx vitest run', true],
    ['npx vitest run src', true],
    ['npx vitest run --shard 1/2', true],
    ['npx vitest run -t total', true],
    ['npx vitest run src/domain/loans', false],
    ['npm exec -- vitest run src/a.test.ts', false],
    ['node scripts/check.mjs', true],
    ['node node_modules/vitest/vitest.mjs run src/a.test.ts', false],
    ['npx vitest --version', null],
    ['npm run check:sql', null],
    ['npm run test:scripts', null],
    ['npx eslint src', null],
    ['npm ci', null],
    ['npm run test:browser', true],
    ['npm run test:browser -- e2e/drive-sync.spec.ts', false],
    ['npx playwright test', true],
    ['npx playwright test -g sync', true],
    ['npx playwright test e2e/a.spec.ts:12 --workers 2', false],
    ['npx playwright test e2e/a.spec.ts e2e/b.spec.ts', true],
    ['npx playwright test drive', true],
    ['npx playwright test --list', null],
    ['npx playwright install chromium', null],
  ]) {
    it(`${text}: ${expected === null ? 'none' : expected ? 'full' : 'partial'}`, () => {
      const [name, ...args] = text.split(' ');
      assert.equal(testRunOf(name, args)?.full ?? null, expected);
    });
  }
});

describe('the runner', () => {
  it('lets two in, holds the third until one is done, and sees a changed setting', async () => {
    const said = [];
    const options = { scope: `exospine-trial-${process.pid}`, every: 20, say: (line) => said.push(line) };
    let max = 2;
    const [one, two] = [await waitForPlace(() => max, options), await waitForPlace(() => max, options)];
    let third = null;
    const waiting = waitForPlace(() => max, options).then((place) => (third = place));
    await new Promise((done) => setTimeout(done, 150));
    assert.equal(third, null);
    assert.equal(said.length, 1);
    one.close();
    await waiting;
    assert.ok(third);
    max = 3;
    const fourth = await waitForPlace(() => max, options);
    for (const place of [two, third, fourth]) place.close();
  });

  it('frees the place of a run that was killed', async () => {
    const scope = `exospine-killed-${process.pid}`;
    const url = new URL('../test-run.mjs', import.meta.url).href;
    const script = `import { waitForPlace } from '${url}'; await waitForPlace(() => 1, { scope: '${scope}' }); console.log('in'); setInterval(() => {}, 1000);`;
    const holder = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'inherit'] });
    await once(holder.stdout, 'data');
    holder.kill('SIGKILL');
    await once(holder, 'exit');
    (await waitForPlace(() => 1, { scope, every: 20 })).close();
  });

  it('sets the workers, wins over the number of the shell, and passes the exit code on', () => {
    mkdirSync(join(dir, 'app'), { recursive: true });
    writeFileSync(join(dir, 'app', 'vitest.mjs'), 'console.log(`workers=${process.env.VITEST_MAX_WORKERS} ${process.argv.slice(2).join("|")}`); process.exit(7);');
    const env = { ...copy.env, VITEST_MAX_WORKERS: '32' };
    const runner = join(copy.root, '.agents', 'test-run.mjs');
    const run = spawnSync(process.execPath, [runner, 'node', './vitest.mjs', 'run', 'src/a b.test.ts'], { cwd: join(dir, 'app'), env, encoding: 'utf8' });
    assert.match(run.stdout, /small run, at most 3 workers/);
    assert.match(run.stdout, /workers=3 run\|src\/a b\.test\.ts/);
    assert.equal(run.status, 7);
    const wrong = spawnSync(process.execPath, [runner, 'npm', 'ci'], { env, encoding: 'utf8' });
    assert.equal(wrong.status, 2);
    assert.match(wrong.stderr, /give a test command/);
  });

  it('knows a script that drives a browser, and lets only such a one be quick', () => {
    writeFileSync(join(dir, 'walk.mjs'), "if (process.argv[2]) await import('@playwright/test');\nconsole.log('walked');\n");
    writeFileSync(join(dir, 'plain.mjs'), '// playwright is only named here\n');
    assert.deepEqual(testRunOf('node', ['walk.mjs'], dir), { full: true, walk: true });
    assert.equal(testRunOf('node', ['plain.mjs'], dir), null);
    assert.equal(testRunOf('node', ['gone.mjs'], dir), null);
    const runner = join(copy.root, '.agents', 'test-run.mjs');
    const run = (...words) => spawnSync(process.execPath, [runner, ...words], { cwd: dir, env: copy.env, encoding: 'utf8' });
    assert.match(run('--quick', 'node', 'walk.mjs').stdout, /small run[^]*walked/);
    assert.match(run('--quick', 'npm', 'run', 'check').stderr, /only for a browser script/);
  });

  it('gives Playwright the workers of the settings as its last option', () => {
    mkdirSync(join(dir, 'pw', 'node_modules', '.bin'), { recursive: true });
    writeFileSync(join(dir, 'pw', 'package.json'), '{"scripts":{"test:browser":"node say.cjs"}}');
    writeFileSync(join(dir, 'pw', 'say.cjs'), 'console.log("got " + process.argv.slice(2).join(" "));');
    const runner = join(copy.root, '.agents', 'test-run.mjs');
    const run = (...words) => spawnSync(process.execPath, [runner, ...words], { cwd: join(dir, 'pw'), env: copy.env, encoding: 'utf8' }).stdout;
    assert.match(run('npm', 'run', 'test:browser', '--', 'e2e/a.spec.ts', '--workers=9'), /got e2e\/a\.spec\.ts --workers=9 --workers=2/);
    assert.match(run('npm', 'run', 'test:browser'), /full run[^]*got --workers=2/);
  });

  it('stops on a missing or wrong setting', () => {
    for (const testing of [undefined, { maxFullRuns: 2 }, { maxFullRuns: 2, vitestMaxWorkers: 8 }, { maxFullRuns: 0, vitestMaxWorkers: 8, browserMaxWorkers: 4 }, { maxFullRuns: 2, vitestMaxWorkers: '8', browserMaxWorkers: 4 }]) {
      assert.throws(() => testSettings({ testing }), /must be a whole number/);
    }
  });
});
