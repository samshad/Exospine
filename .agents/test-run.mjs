// Every test command of every agent goes through here, from the folder it tests:
//   node "<main checkout>/.agents/test-run.mjs" npm run check
//   node "<main checkout>/.agents/test-run.mjs" npx vitest run src/domain/loans
// It sets Vitest's workers to `testing.vitestMaxWorkers` of `workflow.config.json`, and lets at most
// `testing.maxFullRuns` full runs work at a time on this PC; the next one waits here for its turn.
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
export async function waitForPlace(max, { scope = 'exospine-full-test', every = LOOK_AGAIN_MS, say = console.log } = {}) {
  let saidAt = -Infinity;
  for (;;) {
    const places = max();
    for (let place = 1; place <= places; place += 1) {
      const server = await take(scope, place);
      if (server) return server;
    }
    if (Date.now() - saidAt >= SAY_AGAIN_MS) {
      say(`[test-run] ${places} full test run(s) at work, the most \`testing.maxFullRuns\` allows. Waiting for a free place; do not start another.`);
      saidAt = Date.now();
    }
    await sleep(every);
  }
}

/** The two settings. A missing one stops the run: no number of our own. */
export function testSettings(config = readConfig()) {
  const { maxFullRuns, vitestMaxWorkers } = config.testing ?? {};
  for (const [name, value] of Object.entries({ maxFullRuns, vitestMaxWorkers })) {
    if (!Number.isInteger(value) || value < 1) throw new Error(`\`testing.${name}\` in .agents/workflow.config.json must be a whole number from 1. Tell the Owner.`);
  }
  return { maxFullRuns, vitestMaxWorkers };
}

const quoted = (arg) => (/^[\w@%+=:,./\\-]+$/.test(arg) ? arg : JSON.stringify(arg));

async function main([program, ...args]) {
  const run = testRunOf(program, args);
  if (!run) throw new Error('give a test command, such as `npm run check` or `npx vitest run <files>`.');
  testSettings();
  const place = run.full ? await waitForPlace(() => testSettings().maxFullRuns) : null;
  const { vitestMaxWorkers } = testSettings();
  console.log(`[test-run] ${run.full ? 'full' : 'partial'} run, ${vitestMaxWorkers} Vitest workers`);
  const child = spawn([program, ...args].map(quoted).join(' '), {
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
  place?.close();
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
