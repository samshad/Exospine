// @vitest-environment node
import { utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { getCycleStartDay, setCycleStartDayStatement } from '../repositories/settings-repository';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

async function open(): Promise<void> {
  client = await createMemoryClient();
  await migrate(client);
}

describe('Cycle start day in synced_settings', () => {
  it('reads day 1 when no row exists', async () => {
    await open();
    expect(await getCycleStartDay(client)).toBe(1);
  });

  it('saves 25 in one row under the key cycleStartDay and reads it back', async () => {
    await open();
    await client.transaction([setCycleStartDayStatement(25, utcMillis(10))]);
    await client.transaction([setCycleStartDayStatement(25, utcMillis(20))]);
    expect(await getCycleStartDay(client)).toBe(25);
    const rows = await client.query<{ key: string; value: string }>(
      'SELECT key, value FROM synced_settings',
    );
    expect(rows).toEqual([{ key: 'cycleStartDay', value: '25' }]);
  });

  it.each([0, 32, 2.5])('refuses to write %j and keeps the previous day', async (bad) => {
    await open();
    await client.transaction([setCycleStartDayStatement(25, utcMillis(10))]);
    expect(() => setCycleStartDayStatement(bad, utcMillis(20))).toThrow(RangeError);
    expect(await getCycleStartDay(client)).toBe(25);
    const rows = await client.query<{ value: string }>('SELECT value FROM synced_settings');
    expect(rows).toEqual([{ value: '25' }]);
  });

  it.each(['0', '32', '2.5', 'abc', ''])('reads a bad stored value %j as day 1', async (bad) => {
    await open();
    await client.transaction([
      {
        sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('cycleStartDay', ?, 1)",
        params: [bad],
      },
    ]);
    expect(await getCycleStartDay(client)).toBe(1);
  });
});
