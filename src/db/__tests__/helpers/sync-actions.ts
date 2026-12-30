/** Replace and Take over of plan §10 as two cases of one shape, and what "nothing changed" means. */
import { expect } from 'vitest';

import { entries, holdings } from './sync-data';
import type { Device, World } from './sync-devices';
import { storedPlace } from './sync-row';
import { joinChoiceAfterRestore, restoredElsewhere, safetyFiles } from './sync-scenarios';

export interface ActionCase {
  name: 'Replace' | 'Take over';
  /** `a` has the data that stands in Drive; `b` is about to lose its own. */
  setUp(world: World): Promise<{ a: Device; b: Device }>;
  act(b: Device): Promise<unknown>;
  reason: 'replace' | 'take-over';
  /** What `b` holds before, and after a good run: Entry id to cents. */
  before: Record<string, number>;
  after: Record<string, number>;
}

export const REPLACING: ActionCase = {
  name: 'Replace',
  setUp: joinChoiceAfterRestore,
  act: (b) => b.database.sync.replace(),
  reason: 'replace',
  before: { tea: 1200 },
  after: { rent: 1100 },
};

export const TAKING_OVER: ActionCase = {
  name: 'Take over',
  setUp: restoredElsewhere,
  act: (b) => b.check(),
  reason: 'take-over',
  before: { later: 1200, mine: 1300, old: 1100 },
  after: { old: 1100 },
};

export const CASES = [REPLACING, TAKING_OVER];

export const amountsOf = async (device: Device) =>
  Object.fromEntries((await entries(device)).map((row) => [row.id, row.amount]));

export const copyIds = (world: World) => new Set(safetyFiles(world.drive).map((file) => file.id));

export const copiesSince = (world: World, old: ReadonlySet<string>) =>
  safetyFiles(world.drive).filter((file) => !old.has(file.id));

/** The Entries a Safety Backup holds: id to cents. */
export const copyAmounts = (text: string) =>
  Object.fromEntries(
    (JSON.parse(text) as { data: { entries: { id: string; amount: number }[] } }).data.entries.map(
      (row) => [row.id, row.amount],
    ),
  );

/**
 * All that an action could have touched: the Device with its preferences and place, and every
 * Drive file but the Safety Backups, of which the ids are kept.
 */
export async function standingOf(world: World, device: Device) {
  return {
    holdings: await holdings(device),
    preferences: await device.query('SELECT * FROM device_preferences ORDER BY key'),
    place: await storedPlace(device),
    files: world.drive
      .files()
      .filter((file) => !safetyFiles(world.drive).some((copy) => copy.id === file.id))
      .map(({ name, text, properties }) => ({ name, text, properties })),
    copies: [...copyIds(world)],
  };
}

export async function expectStanding(
  world: World,
  device: Device,
  before: Awaited<ReturnType<typeof standingOf>>,
) {
  expect(await standingOf(world, device)).toEqual(before);
}
