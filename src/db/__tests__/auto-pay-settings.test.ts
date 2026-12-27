// @vitest-environment node
import { DEFAULT_AUTO_PAY_SETTINGS, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  getAutoPaySettings,
  setAutoPaySettingStatement,
} from '../repositories/settings-repository';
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

describe('auto-pay settings in synced_settings', () => {
  it('reads the defaults when no row exists: only Subscriptions pay themselves', async () => {
    await open();
    expect(await getAutoPaySettings(client)).toEqual(DEFAULT_AUTO_PAY_SETTINGS);
    expect(DEFAULT_AUTO_PAY_SETTINGS).toEqual({
      upcoming: false,
      repeating: false,
      subscriptions: true,
      originalDay: true,
    });
  });

  it('round-trips each switch on its own key, which syncs like every setting', async () => {
    await open();
    await client.transaction([
      setAutoPaySettingStatement('upcoming', true, utcMillis(10)),
      setAutoPaySettingStatement('subscriptions', false, utcMillis(10)),
      setAutoPaySettingStatement('originalDay', false, utcMillis(10)),
    ]);
    expect(await getAutoPaySettings(client)).toEqual({
      upcoming: true,
      repeating: false,
      subscriptions: false,
      originalDay: false,
    });
    const keys = await client.query<{ key: string }>(
      'SELECT key FROM synced_settings ORDER BY key',
    );
    expect(keys.map((r) => r.key)).toEqual([
      'autoPayOriginalDay',
      'autoPaySubscriptions',
      'autoPayUpcoming',
    ]);
  });

  it('reads a bad stored value as the switch default', async () => {
    await open();
    await client.transaction([
      {
        sql: `INSERT INTO synced_settings (key, value, updated_at) VALUES
          ('autoPayUpcoming', 'yes', 1), ('autoPaySubscriptions', '', 1),
          ('autoPayRepeating', '1', 1), ('autoPayOriginalDay', 'FALSE', 1)`,
      },
    ]);
    expect(await getAutoPaySettings(client)).toEqual(DEFAULT_AUTO_PAY_SETTINGS);
  });
});
