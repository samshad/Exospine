/**
 * Plan §10 "Usable files" and its money-write rows 2 and 3: the only file of the marker's epoch is
 * damaged, missing or from a newer version. Nothing changes and no Safety Backup is made.
 */
import { afterEach, describe, expect, it } from 'vitest';

import { ownFileName } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import {
  amountsOf,
  expectStanding,
  REPLACING,
  standingOf,
  TAKING_OVER,
} from './helpers/sync-actions';
import { noticeKinds, untouchedAfterRestore } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

type Damage = 'not JSON' | 'altered' | 'missing' | 'newer';
const DAMAGES: Damage[] = ['not JSON', 'altered', 'missing', 'newer'];

/** `a`'s file, the only one of epoch 1; its Device name becomes "Study laptop". */
async function damage(a: Device, how: Damage) {
  const name = await ownFileName(a);
  const file = world.drive.files().find((one) => one.name === name);
  if (file?.properties.epoch !== '1') throw new Error(`no file of epoch 1: ${name}`);
  if (how === 'missing') {
    // A file of an older epoch stays: else Drive holds none at all, and §9 uploads there.
    world.drive.seed('v1-device-stale.json', file.text, { ...file.properties, epoch: '0' });
    await world.drive.remove(file.id);
    return;
  }
  const envelope = JSON.parse(file.text) as {
    migrations: string[];
    data: { entries: { amount: number }[] };
  };
  // The checksum stays that of the old values.
  for (const row of envelope.data.entries) row.amount = 999_999;
  const newer = JSON.parse(file.text) as { migrations: string[] };
  newer.migrations.push('0999-later');
  const text = {
    'not JSON': 'not json at all',
    altered: JSON.stringify(envelope),
    newer: JSON.stringify(newer),
  }[how];
  await world.drive.update(file.id, { deviceName: 'Study laptop' }, text);
}

const NEWER = { kind: 'newer-version', found: 999, supported: 550, device: 'Study laptop' };

/** What the status says, per fault: the damaged file named, `missing`, or the newer notice. */
function expectSaid(b: Device, how: Damage, trouble: boolean) {
  if (how === 'not JSON' || how === 'altered') {
    expect(b.status().damaged).toEqual(['Study laptop']);
  }
  if (how === 'missing' && trouble) expect(b.status().trouble).toBe('missing');
  if (how === 'newer') expect(b.status().notices).toContainEqual(NEWER);
  else expect(noticeKinds(b)).not.toContain('newer-version');
  expect(noticeKinds(b)).not.toContain('restored');
}

const ANSWER = {
  'not JSON': { kind: 'damaged', devices: ['Study laptop'] },
  altered: { kind: 'damaged', devices: ['Study laptop'] },
  missing: { kind: 'missing' },
  newer: { kind: 'newer' },
};

describe('§10 Usable files', () => {
  it.each(DAMAGES)('Replace, the file %s: nothing changes', async (how) => {
    const { a, b } = await REPLACING.setUp(world);
    await damage(a, how);
    const before = await standingOf(world, b);

    expect(await b.database.sync.replace()).toEqual(ANSWER[how]);
    await b.quiet();

    await expectStanding(world, b, before);
    expect(await amountsOf(b)).toEqual({ tea: 1200 });
    expectSaid(b, how, false);
    if (how !== 'newer') expect(noticeKinds(b)).toContain('join-choice');
  });

  it.each(DAMAGES)('Untouched Device, the file %s: nothing changes', async (how) => {
    const { a, b } = await untouchedAfterRestore(world);
    await damage(a, how);
    const before = await standingOf(world, b);

    await b.connect();

    await expectStanding(world, b, before);
    expect(await amountsOf(b)).toEqual({});
    expectSaid(b, how, true);
  });

  it.each(DAMAGES)('Take over, the file %s: nothing changes', async (how) => {
    const { a, b } = await TAKING_OVER.setUp(world);
    await damage(a, how);
    const before = await standingOf(world, b);

    await b.check();

    await expectStanding(world, b, before);
    expect(await amountsOf(b)).toEqual(TAKING_OVER.before);
    expectSaid(b, how, true);
  });
});
