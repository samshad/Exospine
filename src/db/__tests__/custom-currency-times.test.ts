// @vitest-environment node
/** #691: a time only a hand-made Backup holds, for example one in nanoseconds. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listCustomCurrencies } from '../repositories/custom-currency-repository';
import { migrate } from '../schema/migrate';
import { saveCurrency } from '../testing/currency-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
beforeEach(async () => {
  client = await createMemoryClient();
  await migrate(client);
});
afterEach(async () => {
  await client.close();
});

const HUGE = '1700000000000000001';
const created = () =>
  client.query('SELECT name, CAST(created_at AS TEXT) AS created_at FROM custom_currencies');

describe('the times of a Custom Currency', () => {
  it('too big to read exactly still let it be listed and renamed, and stay as stored', async () => {
    await saveCurrency(client, 'PTS', 0, 100);
    await client.transaction([
      {
        sql: `UPDATE custom_currencies SET name = 'Old', created_at = ${HUGE}, updated_at = ${HUGE}`,
      },
    ]);
    expect(await listCustomCurrencies(client)).toHaveLength(1);

    await saveCurrency(client, 'PTS', 0, 200);

    expect(await created()).toEqual([{ name: 'Coin', created_at: HUGE }]);
    expect(await listCustomCurrencies(client)).toMatchObject([{ name: 'Coin' }]);
  });

  it('of an ordinary size are listed exactly as stored', async () => {
    await saveCurrency(client, 'PTS', 0, 1_766_000_000_123);
    await saveCurrency(client, 'PTS', 0, 1_766_000_000_457);
    expect(await listCustomCurrencies(client)).toMatchObject([
      { createdAt: 1_766_000_000_123, updatedAt: 1_766_000_000_457 },
    ]);
  });
});
