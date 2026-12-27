// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

describe('primaryAccountId preference', () => {
  it('reads none when unset, then reads what was set, and stays out of synced_settings', async () => {
    client = await createMemoryClient();
    await migrate(client);
    expect(await getDevicePreference(client, 'primaryAccountId')).toBeNull();
    await client.transaction([setDevicePreferenceStatement('primaryAccountId', 'acc-x')]);
    expect(await getDevicePreference(client, 'primaryAccountId')).toBe('acc-x');
    const synced = await client.query('SELECT key FROM synced_settings');
    expect(synced.some((r) => r.key === 'primaryAccountId')).toBe(false);
  });
});
