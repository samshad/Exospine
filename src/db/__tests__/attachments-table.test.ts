// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';

describe('the table of Attachments', () => {
  it('has its columns, text or whole numbers, and none beside the key may be null', async () => {
    const client = await createMemoryClient();
    await migrate(client);

    const columns = await client.query<{ name: string; type: string; notnull: number }>(
      'SELECT name, type, "notnull" FROM pragma_table_info(\'entry_attachments\')',
    );

    expect(columns.map((c) => [c.name, c.type])[0]).toEqual(['id', 'TEXT']);
    expect(columns.slice(1).map((c) => [c.name, c.type, c.notnull])).toEqual([
      ['entry_id', 'TEXT', 1],
      ['drive_file_id', 'TEXT', 1],
      ['file_name', 'TEXT', 1],
      ['media_type', 'TEXT', 1],
      ['size', 'INTEGER', 1],
      ['created_at', 'INTEGER', 1],
      ['updated_at', 'INTEGER', 1],
    ]);
  });
});
