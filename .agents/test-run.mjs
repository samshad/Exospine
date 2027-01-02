// Every test command of every agent goes through here, from the folder it tests:
//   node "<main checkout>/.agents/test-run.mjs" npm run check
//   node "<main checkout>/.agents/test-run.mjs" npx vitest run src/domain/loans
//   node "<main checkout>/.agents/test-run.mjs" npx playwright test e2e/sync.spec.ts
//   node "<main checkout>/.agents/test-run.mjs" [--quick] node .tmp/walk.mjs     (a browser script)
// From `workflow.config.json` it takes the workers of Vitest (`testing.vitestMaxWorkers`) and the browsers
// of Playwright (`testing.browserMaxWorkers`), and it lets at most
// `testing.maxFullRuns` full runs work at a time on this PC; the next one waits here for its turn.
// Large browser runs are full runs too. `--quick` is for a browser script that looks at one screen only.
// Playwright tests also wait for each other: they share one local address, so a second run beside the
// first would test the app of the first.
// A place is a named pipe, which Windows frees by itself when its holder dies, so none stays taken.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { readConfig } from './guard/config.mjs';
import { testRunOf } from './guard/tests.mjs';

const LOOK_AGAIN_MS = 3000;
const SAY_AGAIN_MS = 5 * 60_000;
const pipe = (scope, place) => (process.platform === 'win32' ? `\\\\.\\pipe\\${scope}-${place}` : `\0${scope}-${place}`);

/** The open server is the place; null when another run holds it. */
function take(scope, place) {
  return new Promise((done, fail) => {
    const server = createServer((socket) => socket.destroy());
    server.once('error', (error) => (error.code === 'EADDRINUSE' || error.code === 'EACCES' ? done(null) : fail(error)));
    server.listen(pipe(scope, place), () => done(server));
  });
}

/** Waits for one of `max()` places, which is asked each time, so a changed setting counts at once. */
export async function waitForPlace(max, { scope = 'exospine-full-test', every = LOOK_AGAIN_MS, say = console.log, whom = 'full test' } = {}) {
  let saidAt = -Infinity;
  for (;;) {
    const places = max();
    for (let place = 1; place <= places; place += 1) {
      const server = await take(scope, place);
      if (server) return server;
    }
    if (Date.now() - saidAt >= SAY_AGAIN_MS) {
      say(`[test-run] ${places} ${whom} run(s) at work, and no more may run at a time. Waiting for a free place; do not start another.`);
      saidAt = Date.now();
    }
    await sleep(every);
  }
}

/** The settings. A missing one stops the run: no number of our own. */
export function testSettings(config = readConfig()) {
  const { maxFullRuns, vitestMaxWorkers, browserMaxWorkers } = config.testing ?? {};
  for (const [name, value] of Object.entries({ maxFullRuns, vitestMaxWorkers, browserMaxWorkers })) {
    if (!Number.isInteger(value) || value < 1) throw new Error(`\`testing.${name}\` in .agents/workflow.config.json must be a whole number from 1. Tell the Owner.`);
  }
  return { maxFullRuns, vitestMaxWorkers, browserMaxWorkers };
}

/** Playwright opens one browser for each worker, half the processor by default. The last option wins. */
function withWorkers(program, args, { browser }, workers) {
  if (!browser) return [program, ...args];
  const needsDashes = program === 'npm' && !args.includes('--');
  return [program, ...args, ...(needsDashes ? ['--'] : []), `--workers=${workers}`];
}

const quoted = (arg) => (/^[\w@%+=:,./\\-]+$/.test(arg) ? arg : JSON.stringify(arg));

async function main(words) {
  const quick = words[0] === '--quick';
  const [program = '', ...args] = quick ? words.slice(1) : words;
  const run = testRunOf(program, args);
  if (!run) throw new Error('give a test command, such as `npm run check` or `npx vitest run <files>`.');
  if (quick && !run.walk) throw new Error('`--quick` is only for a browser script of your own that looks at one screen.');
  testSettings();
  const isFull = run.full && !quick;
  // Always in this order, so that two runs never wait for each other.
  const places = [];
  if (run.browser) places.push(await waitForPlace(() => 1, { scope: 'exospine-browser-test', whom: 'Playwright' }));
  if (isFull) places.push(await waitForPlace(() => testSettings().maxFullRuns));
  const { vitestMaxWorkers, browserMaxWorkers } = testSettings();
  const workers = run.browser ? browserMaxWorkers : vitestMaxWorkers;
  console.log(`[test-run] ${isFull ? 'full' : 'small'} run, ${run.walk ? 'one script' : `at most ${workers} workers`}`);
  const child = spawn(withWorkers(program, args, run, workers).map(quoted).join(' '), {
    shell: true,
    stdio: 'inherit',
    env: { ...process.env, VITEST_MAX_WORKERS: String(vitestMaxWorkers) },
  });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
      else child.kill(signal);
    });
  }
  const code = await new Promise((done, fail) => child.once('error', fail).once('close', (exit) => done(exit ?? 1)));
  for (const place of places) place.close();
  return code;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(`[test-run] ${error.message}`);
    process.exitCode = 2;
  }
}
