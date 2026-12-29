// `npm run check`: every step of the gate, in two lanes that run side by side.
// The tests take most of the time, so they have a lane alone; the light steps run
// one after another beside them, those most likely to be red first. `typecheck` and
// `build:strict` share a lane, so they never run at the same time.
// The first red step stops everything. Exit 0 only when every step ended with 0.
// CI runs each lane on a machine of its own, and the tests in several parts.
// Usage: node scripts/check.mjs [folder with the package.json, default: this repo]
//   [--lane=<name>: that lane alone] [--shard=<part>/<parts>: with --lane=test, one part]
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

export const LANES = {
  test: ['test'],
  light: [
    'typecheck',
    'lint',
    'check:sql',
    'check:text-once',
    'check:words',
    'test:scripts',
    'dupes',
    'build:strict',
    'format:check',
  ],
};

const WINDOWS = process.platform === 'win32';
const GRACE_MS = 5000;

/** True while the process exists; a negative id asks about a whole process group (not on Windows). */
function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

/** Waits until every id is gone; false when one is still there after the grace time. */
async function waitGone(pids) {
  const end = Date.now() + GRACE_MS;
  while (pids.some(isAlive)) {
    if (Date.now() > end) return false;
    await sleep(25);
  }
  return true;
}

/** Ends a process and all its descendants with taskkill, and returns the ids it named. */
function taskkillTree(pid) {
  return new Promise((resolve) => {
    const kill = spawn('taskkill', ['/pid', String(pid), '/t', '/f'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let text = '';
    kill.stdout.on('data', (chunk) => (text += chunk));
    kill.stderr.on('data', (chunk) => (text += chunk));
    kill.on('error', () => resolve([pid]));
    // Each line names a process and its parent; the first process's parent is this script.
    kill.on('close', () => {
      const named = [...text.matchAll(/\d+/g)].map(Number);
      resolve([...new Set([pid, ...named])].filter((id) => id > 0 && id !== process.pid));
    });
  });
}

/** Ends the whole process tree of a step; false when something of it is still running. */
async function endTree(pid) {
  if (WINDOWS) return waitGone(await taskkillTree(pid));
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    try {
      process.kill(-pid, signal);
    } catch {
      return !isAlive(-pid);
    }
    if (await waitGone([-pid])) return true;
  }
  return false;
}

/** Reads the command line; `error` says why it cannot be followed. */
function readArgs(args) {
  let root;
  let lane;
  let shard;
  for (const arg of args) {
    if (arg.startsWith('--lane=')) lane = arg.slice('--lane='.length);
    else if (arg.startsWith('--shard=')) shard = arg.slice('--shard='.length);
    else if (arg.startsWith('-')) return { error: `unknown option ${JSON.stringify(arg)}` };
    else root ??= arg;
  }
  const names = Object.keys(LANES);
  if (lane !== undefined && !names.includes(lane)) {
    return { error: `unknown lane ${JSON.stringify(lane)}: use ${names.join(' or ')}` };
  }
  if (shard !== undefined) {
    if (lane !== 'test') return { error: '--shard works only with --lane=test' };
    // The value goes into a shell command, so nothing but two numbers gets through.
    const [, part, parts] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(shard) ?? [];
    if (part === undefined || Number(part) > Number(parts)) {
      return { error: `bad --shard ${JSON.stringify(shard)}: use for example 2/6` };
    }
  }
  return { root, lane, shard };
}

/** Runs the lanes in `root`, or `lane` alone; true only when every step of them passed. */
async function runChecks(root, lane, shard) {
  const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const lanes = lane === undefined ? Object.values(LANES) : [LANES[lane]];
  // As `npm run` does, so a script finds the tools of the repo by name.
  process.env.PATH = join(root, 'node_modules', '.bin') + delimiter + process.env.PATH;
  const steps = new Map(lanes.flat().map((name) => [name, { state: 'not started' }]));
  let outputClosed = false;
  const print = (text) => {
    if (!outputClosed) process.stdout.write(`${text}\n`);
  };
  let stopping;

  function finish(name, step, state, detail, showOutput) {
    if (step.state !== 'running') return;
    step.state = state;
    step.seconds = (Date.now() - step.startedAt) / 1000;
    const output = Buffer.concat(step.output).toString().trimEnd();
    if (showOutput && output) print(`\n----- ${name} -----\n${output}`);
    print(`[check] ${name}: ${state}${detail}, ${step.seconds.toFixed(1)} s`);
    step.done(state);
  }

  /** Stops every running step, once; `interrupted` also shows how far each one came. */
  function stopAll(interrupted) {
    stopping ??= Promise.all(
      [...steps].map(async ([name, step]) => {
        if (step.state !== 'running') return;
        step.killed = true;
        const gone = step.child.pid === undefined || (await endTree(step.child.pid));
        if (!gone) print(`[check] ${name}: a process of tree ${step.child.pid} may still run`);
        step.child.stdout?.destroy();
        step.child.stderr?.destroy();
        finish(name, step, 'stopped', '', interrupted);
      }),
    );
    return stopping;
  }

  function runStep(name) {
    const step = steps.get(name);
    return new Promise((resolve) => {
      Object.assign(step, { state: 'running', startedAt: Date.now(), output: [], done: resolve });
      print(`[check] ${name}: start`);
      if (!scripts[name]) {
        finish(name, step, 'failed', ' (cannot start: no such script in package.json)', false);
        return;
      }
      // The step gets its own process group, or on Windows its own hidden console, so a
      // Ctrl+C reaches this script alone, which then ends the whole tree itself.
      // Not `node --run`: it does not pass on the exit code of the script.
      const part = name === 'test' && shard !== undefined ? ` --shard=${shard}` : '';
      step.child = spawn(scripts[name] + part, {
        cwd: root,
        shell: true,
        detached: !WINDOWS,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      step.child.stdout?.on('data', (chunk) => step.output.push(chunk));
      step.child.stderr?.on('data', (chunk) => step.output.push(chunk));
      step.child.on('error', (error) =>
        finish(name, step, 'failed', ` (cannot start: ${error.message})`, true),
      );
      step.child.on('close', (code, signal) => {
        if (step.killed) return;
        if (code === 0) finish(name, step, 'passed', '', true);
        else finish(name, step, 'failed', ` (${signal ?? `exit ${code}`})`, true);
      });
    });
  }

  async function runLane(names) {
    for (const name of names) {
      if (stopping) return;
      if ((await runStep(name)) !== 'passed') await stopAll(false);
    }
  }

  const interrupt = (signal) => {
    print(`\n[check] ${signal}: stopping`);
    void stopAll(true);
  };
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  for (const signal of signals) process.on(signal, interrupt);
  // The reader is gone (`npm run check | head`), which only a failed print tells. The
  // listener stays to the end: the last print can fail too, and that is red as well.
  process.stdout.on('error', () => {
    outputClosed = true;
    process.exitCode = 1;
    void stopAll(false);
  });

  const startedAt = Date.now();
  await Promise.all(lanes.map(runLane));
  await stopping;
  for (const signal of signals) process.off(signal, interrupt);

  const rows = [...steps].map(([name, { state, seconds }]) => {
    const time = seconds === undefined ? '-' : seconds.toFixed(1);
    return `${name.padEnd(20)}${state.padEnd(13)}${time.padStart(7)}`;
  });
  const passed = !stopping && [...steps.values()].every(({ state }) => state === 'passed');
  const total = ((Date.now() - startedAt) / 1000).toFixed(1);
  print(`\n${'step'.padEnd(20)}${'result'.padEnd(13)}seconds\n${rows.join('\n')}`);
  print(`\n[check] ${passed ? 'all steps passed' : 'FAILED'}, ${total} s`);
  return passed;
}

if (import.meta.main) {
  const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
  process.exitCode = 1;
  const { error, root, lane, shard } = readArgs(process.argv.slice(2));
  if (error) console.error(`[check] ${error}`);
  else if (await runChecks(root ?? repo, lane, shard)) process.exitCode = 0;
}
