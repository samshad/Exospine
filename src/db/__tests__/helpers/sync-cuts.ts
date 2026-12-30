/**
 * The column "Cut off" of plan §10 (QB1): one clean run gives the steps of an action (the Drive
 * requests and database writes of the faulted Device). Then the action is run again from a new
 * world for each step, broken there, and the app is started again. A row: `sync-row.ts`.
 */
import { expect } from 'vitest';

import type { FakeDriveOp } from '../../testing/fake-drive';
import { holdings } from './sync-data';
import { createWorld, type Device, tick, type World } from './sync-devices';
import { expectEnd, expectItems, expectPlace, type Pair, type Row } from './sync-row';
import { noticeKinds, safetyFiles } from './sync-scenarios';

export type { Row } from './sync-row';

export const FAULTS = [
  'a Drive request that fails',
  'a Drive request whose answer is lost',
  'a refused database write',
  'a database write whose answer is lost',
] as const;
export type Fault = (typeof FAULTS)[number];

const isDrive = (fault: Fault) => fault.startsWith('a Drive');

/** Each step of the action, waited for unless its Device dies at it, when it never answers. */
async function run(row: Row, pair: Pair) {
  for (const { on, run: work } of row.act) {
    const device = pair[on];
    let settled = false;
    void work(device).then(() => {
      settled = true;
    });
    // Read through a call: it changes while this waits.
    const answered = () => settled;
    while (!answered() && !device.dead) await tick();
    await device.quiet();
  }
}

async function start(row: Row) {
  const world = createWorld();
  const pair = await row.setUp(world);
  await expectItems(pair.a, row.before.a);
  await expectItems(pair.b, row.before.b);
  const old = new Set(safetyFiles(world.drive).map((file) => file.id));
  return { world, pair, old, device: pair[row.faulted] };
}

const known = new Map<Row, ReturnType<typeof clean>>();

/** The same for one row each time, so the tests of one row share one clean run. */
export function stepsOf(row: Row) {
  const found = known.get(row) ?? clean(row);
  known.set(row, found);
  return found;
}

async function clean(row: Row) {
  const { world, pair, old, device } = await start(row);
  const sent = device.net.sent.length;
  const written = device.disk.writes();
  await run(row, pair);
  const requests = device.net.sent.slice(sent).map((one) => one.op);
  const writes = device.disk.writes() - written;
  await world.settle();
  await endOf(world, row, pair, old);
  world.end();
  return { requests, writes };
}

const endOf = (world: World, row: Row, pair: Pair, old: ReadonlySet<string>) =>
  row.end ? row.end(world, pair) : expectEnd(world, row, pair, old);

function breakAt(device: Device, fault: Fault, step: number, requests: FakeDriveOp[]) {
  const op = requests[step] ?? 'list';
  const skip = requests.slice(0, step).filter((one) => one === op).length;
  if (fault === 'a Drive request that fails') device.net.failAt(op, { skip });
  else if (fault === 'a Drive request whose answer is lost') {
    device.net.cutAt(op, { skip, done: true });
  } else if (fault === 'a refused database write') device.disk.failWrite({ skip: step });
  else device.disk.cutAtWrite({ skip: step, done: true });
}

/** The data is whole, old or new, and the question is open only where nothing has changed. */
async function expectAfterCut(
  row: Row,
  world: World,
  device: Device,
  whole: Awaited<ReturnType<typeof holdings>>,
  at: string,
) {
  await device.restart({ connect: false });
  const now = await holdings(device);
  const unchanged = JSON.stringify(now) === JSON.stringify(whole);
  await expectItems(device, (unchanged ? row.before : row.after)[row.faulted], at);
  if (!unchanged) await expectPlace(world, device, row.places?.[row.faulted] ?? row.epoch, at);
  await device.connect();
  const open = noticeKinds(device).filter((kind) => ['join-choice', 'brake'].includes(kind));
  expect(open, at).toEqual(unchanged && row.question ? [row.question] : []);
  return { asked: open.length > 0, unchanged };
}

async function cutAtStep(row: Row, fault: Fault, step: number, requests: FakeDriveOp[]) {
  const at = `${fault}, step ${String(step + 1)} ${isDrive(fault) ? (requests[step] ?? '') : ''}`;
  const { world, pair, old, device } = await start(row);
  const whole = await holdings(device);
  const reached = () => (isDrive(fault) ? device.net.sent.length : device.disk.writes());
  const from = reached();
  breakAt(device, fault, step, requests);
  await run(row, pair);
  // The planned fault really happened, on this Device.
  expect(reached() - from, at).toBeGreaterThan(step);
  if (fault === 'a Drive request that fails') expect(device.net.failed(), at).toBe(true);
  expect(device.dead, at).toBe(fault.endsWith('lost'));

  // An open question is answered the same way again. `again` presses only where nothing had
  // changed: data that comes back after it was cleared must not be hidden by a second press.
  const { asked, unchanged } = await expectAfterCut(row, world, device, whole, at);
  if (asked || (unchanged && (await row.again?.(device)))) await run(row, pair);
  await world.settle();
  await endOf(world, row, pair, old).catch((error: unknown) => {
    throw new Error(`${at}: ${String(error)}`);
  });
  world.end();
}

/** Every step of one fault, each in its own world, side by side: they mostly wait on timers. */
export async function cutEveryStep(row: Row, fault: Fault) {
  const { requests } = await stepsOf(row);
  const count = isDrive(fault) ? row.steps.requests : row.steps.writes;
  const apart = row.apart?.fault === fault ? row.apart.step : -1;
  const steps = Array.from({ length: count }, (_, step) => step).filter((step) => step !== apart);
  await Promise.all(steps.map((step) => cutAtStep(row, fault, step, requests)));
}
