// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { hasAnyEntries } from '../repositories/any-entries-query';
import { BIZ, made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

describe('hasAnyEntries', () => {
  it('is false on an empty Ledger', async () => {
    client = await openLedger([]);
    expect(await hasAnyEntries(client)).toBe(false);
  });
  it('is true with Entries only in another Book or older than two months', async () => {
    client = await openLedger([made('old', '2020-01-01', { bookId: BIZ })]);
    expect(await hasAnyEntries(client)).toBe(true);
  });
});
