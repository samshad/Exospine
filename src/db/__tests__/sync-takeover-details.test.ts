/** Plan §10, "Take over a Restore": what stays on the Device, and what the notice points to. */
import { afterEach, describe, expect, it } from 'vitest';

import type { MinorUnits } from '@/domain';

import {
  listDevicePreferences,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { entryStatement, holdings, uploaded } from './helpers/sync-data';
import { createWorld, type Device, PERSON } from './helpers/sync-devices';
import { amountsOf, copiesSince, copyIds, TAKING_OVER } from './helpers/sync-actions';
import {
  backupOf,
  behindBack,
  epochMarker,
  noticeKinds,
  restoreOn,
} from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const preferences = async (device: Device) =>
  Object.fromEntries(await listDevicePreferences(device.database.client));

const kept = ['syncTie', 'syncDeviceId', 'syncDeviceName', 'budgetHistoryChart'];

const only = (all: Record<string, string>) =>
  Object.fromEntries(kept.map((key) => [key, all[key]]));

const cents = (amount: number) => ({ amount: amount as MinorUnits });

describe('§10 a take-over', () => {
  it('keeps the device preferences, and its notice names the copy it made', async () => {
    const { b } = await TAKING_OVER.setUp(world);
    await b.save('preference:own', [
      setDevicePreferenceStatement('syncDeviceName', 'Study laptop'),
      setDevicePreferenceStatement('budgetHistoryChart', 'line'),
    ]);
    const before = only(await preferences(b));
    expect(before).toMatchObject({ syncDeviceName: 'Study laptop', budgetHistoryChart: 'line' });
    expect(before.syncTie).toBeDefined();
    const old = copyIds(world);

    await b.check();

    expect(await amountsOf(b)).toEqual({ old: 1100 });
    expect(only(await preferences(b))).toEqual(before);
    const made = copiesSince(world, old);
    expect(made.map((file) => file.properties.reason)).toEqual(['take-over']);
    expect(b.status().notices).toEqual([{ kind: 'restored', safetyId: made[0]?.id }]);
  });

  it('after two Restores it slept through, takes the last one and stays tied', async () => {
    const a = await world.device({ seed: [entryStatement('old', 1000, cents(1100))] });
    const first = await backupOf(a);
    await a.save('entry:later', [entryStatement('later', 1000, cents(1200))]);
    await a.quiet();
    const second = await backupOf(a);
    await a.save('entry:third', [entryStatement('third', 1000, cents(1400))]);
    await a.quiet();
    const b = await world.device();
    expect(await amountsOf(b)).toEqual({ later: 1200, old: 1100, third: 1400 });
    const tie = (await preferences(b)).syncTie;
    await behindBack(b, async () => {
      await restoreOn(a, first);
      await restoreOn(a, second);
    });

    await b.check();

    expect(await amountsOf(b)).toEqual({ later: 1200, old: 1100 });
    expect(await holdings(b)).toEqual(await holdings(a));
    expect(epochMarker(world.drive).map((one) => one.epoch)).toEqual([2]);
    expect(noticeKinds(b)).toEqual(['restored']);
    expect(b.status().tie).toEqual({ email: PERSON.email });
    expect((await preferences(b)).syncTie).toBe(tie);

    await b.save('entry:after', [entryStatement('after', 1000, cents(1500))]);
    await b.quiet();
    await a.check();

    const sent = (await uploaded(world.drive, b)).entries.map((row) => [row.id, row.amount]);
    expect(Object.fromEntries(sent)).toEqual({ after: 1500, later: 1200, old: 1100 });
    expect(await amountsOf(a)).toEqual({ after: 1500, later: 1200, old: 1100 });
  });
});
