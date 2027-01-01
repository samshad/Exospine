// Which Leads and workers run right now, in every Orca Run on this PC, and who started each one.
// Only Orca knows; the notices hook asks it after a start. No answer throws, and then there is no notice.
import { execFileSync } from 'node:child_process';
import { briefedName, roleNamed } from './session.mjs';

const WAIT_MS = 3000;

function orchestration(...args) {
  // Without the handle of this tab Orca lists every Run, not only the one of this tab.
  const env = { ...process.env };
  delete env.ORCA_TERMINAL_HANDLE;
  const options = { env, encoding: 'utf8', timeout: WAIT_MS, maxBuffer: 1 << 28, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] };
  return JSON.parse(execFileSync('orca', ['orchestration', ...args, '--json'], options)).result;
}

/** `{ role, startedBy }` of each; `startedBy` is the Orca tab of the session that gave the brief. */
export function liveAgents() {
  const { workers } = orchestration('worker-list', '--terminal-state', 'active', '--limit', '100');
  const active = new Set(workers.filter(({ liveness }) => liveness !== 'exited').map(({ taskId }) => taskId));
  if (!active.size) return [];
  const runs = new Set(orchestration('worker-list', '--terminal-state', 'active', '--limit', '100', '--full').workers.map(({ runId }) => runId));
  return [...runs]
    .flatMap((run) => orchestration('task-list', '--run', run, '--full').tasks)
    .filter(({ id }) => active.has(id))
    .map(({ spec, created_by_terminal_handle: startedBy }) => ({ role: roleNamed(briefedName(String(spec))), startedBy }));
}
