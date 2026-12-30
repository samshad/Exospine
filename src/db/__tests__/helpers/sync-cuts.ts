/**
 * The column "Cut off" of plan §10 (QB1): one clean run gives the steps of an action (the Drive
 * requests and database writes of the acting Device). Then the action is run again from a new
 * world for each step, broken there, and the app is started again.
 */
import { expect } from 'vitest';

import type { FakeDriveOp } from '../../testing/fake-drive';
import { entries, holdings } from './sync-data';
import { createWorld, type Device, tick, type World } from './sync-devices';

export interface Row {
  setUp(world: World): Promise<{ a: Device; b: Device }>;
  /** What the person does on `b` (or what `b` does by itself). */
  act(b: Device): Promise<unknown>;
  /** The two states `b` may be in after a cut: its Entry ids before, and after. */
  before: readonly string[];
  after: readonly string[];
  /** Everything that must hold at the end, on both Devices and in Drive. */
  done(world: World, a: Device, b: Device): Promise<void>;
}

export const FAULTS = [
  'a Drive request that fails',
  'a Drive request whose answer is lost',
  'a refused database write',
  'a database write whose answer is lost',
] as const;
export type Fault = (typeof FAULTS)[number];

const isDrive = (fault: Fault) => fault.startsWith('a Drive');

/** The action, waited for unless the Device dies at it, when it never answers. */
async function run(row: Row, b: Device) {
  let settled = false;
  void row.act(b).then(() => {
    settled = true;
  });
  // Read through a call: it changes while this waits.
  const answered = () => settled;
  while (!answered() && !b.dead) await tick();
  await b.quiet();
}

const known = new Map<Row, ReturnType<typeof clean>>();

/** The same for one row each time, so the parts of a cut test share one clean run. */
export function stepsOf(row: Row) {
  const found = known.get(row) ?? clean(row);
  known.set(row, found);
  return found;
}

async function clean(row: Row) {
  const world = createWorld();
  const { a, b } = await row.setUp(world);
  const sent = b.net.sent.length;
  const written = b.disk.writes();
  await run(row, b);
  const requests = b.net.sent.slice(sent).map((one) => one.op);
  const writes = b.disk.writes() - written;
  await world.settle();
  await row.done(world, a, b);
  world.end();
  return { requests, writes };
}

function breakAt(world: World, b: Device, fault: Fault, step: number, requests: FakeDriveOp[]) {
  const op = requests[step] ?? 'list';
  const skip = requests.slice(0, step).filter((one) => one === op).length;
  if (fault === 'a Drive request that fails') world.drive.failNext(op, 'failed', { skip });
  else if (fault === 'a Drive request whose answer is lost') b.net.cutAt(op, { skip, done: true });
  else if (fault === 'a refused database write') b.disk.failWrite({ skip: step });
  else b.disk.cutAtWrite({ skip: step, done: true });
}

/**
 * The person is asked again while the question is open, and answers it the same way; an action
 * that runs by itself has nothing to answer.
 */
async function finish(row: Row, b: Device) {
  await b.check();
  const open = b.status().notices.some((one) => ['join-choice', 'brake'].includes(one.kind));
  if (open) await run(row, b);
}

/** How many tests the steps of one fault are shared among, to stay within the usual timeout. */
export const PARTS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

/** Never half a state after the cut, then the same end as without one. */
export async function cutEveryStep(row: Row, fault: Fault, part: (typeof PARTS)[number]) {
  const { requests, writes } = await stepsOf(row);
  const count = isDrive(fault) ? requests.length : writes;
  expect(count).toBeGreaterThan(0);
  for (let step = part; step < count; step += PARTS.length) {
    const at = `${fault}, step ${String(step + 1)} of ${String(count)} ${
      isDrive(fault) ? (requests[step] ?? '') : ''
    }`;
    const world = createWorld();
    const { a, b } = await row.setUp(world);
    const whole = await holdings(b);
    const reached = () => (isDrive(fault) ? b.net.sent.length : b.disk.writes());
    const from = reached();
    breakAt(world, b, fault, step, requests);
    await run(row, b);
    // The planned fault really happened.
    expect(reached() - from, at).toBeGreaterThan(step);
    expect(b.dead, at).toBe(fault.endsWith('lost'));

    await b.restart({ connect: false });
    const ids = (await entries(b)).map((one) => one.id);
    expect([row.before, row.after], at).toContainEqual(ids);
    if (ids.join() === row.before.join() && row.before.join() !== row.after.join()) {
      expect((await holdings(b)).entries, at).toEqual(whole.entries);
    }

    await b.connect();
    await finish(row, b);
    await world.settle();
    await row.done(world, a, b).catch((error: unknown) => {
      throw new Error(`${at}: ${String(error)}`);
    });
    world.end();
  }
}
