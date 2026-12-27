// @vitest-environment node
import { type EntryId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { unchangedIds } from '../repositories/selection-rows';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;

afterEach(async () => {
  await client.close();
});

describe('unchangedIds', () => {
  it('keeps a row, skips a newer stamp and a deleted row', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const ids = ['kept', 'edited', 'gone'].map((n) => n as EntryId);
    await client.transaction(
      ids.map((id) => createEntryStatement(testEntry({ id, updatedAt: utcMillis(5000) }))),
    );
    await client.transaction([
      { sql: 'UPDATE entries SET updated_at = 9000 WHERE id = ?', params: ['edited'] },
      { sql: 'DELETE FROM entries WHERE id = ?', params: ['gone'] },
    ]);
    const kept = await unchangedIds(
      client,
      ids.map((id) => ({ id, stamp: 5000 })),
    );
    expect([...kept]).toEqual(['kept']);
  });
});
