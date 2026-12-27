/** #691: one bad Custom Currency does not change what the CSV export writes for the others. */
import type { CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { parseCsvText } from '@/domain/csv';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCsvExport } from '../hooks/use-csv-export';
import { entrySeed, testEntry, wrapperFor } from '../testing';
import { setUp } from './installment-race-setup';

const custom = (id: string, code: string, exponent: number) => ({
  sql: `INSERT INTO custom_currencies (id, code, name, symbol, exponent, created_at, updated_at)
    VALUES (?, ?, ?, '', ?, 0, 0)`,
  params: [id, code, code, exponent],
});

describe('the CSV export beside a bad Custom Currency', () => {
  it('writes 500 PTS of a 0 decimal currency as 500', async () => {
    const { db, database } = await setUp();
    await db.transaction([
      custom('pts', 'PTS', 0),
      custom('pts2', 'pts', 2),
      custom('usd', 'USD', 0),
      ...entrySeed([
        testEntry({
          id: 'points' as EntryId,
          categoryId: null,
          currency: 'PTS' as CurrencyCode,
          amount: 500 as MinorUnits,
        }),
      ]),
    ]);
    const { result } = renderHook(() => useCsvExport(), { wrapper: wrapperFor(database) });
    const table = parseCsvText((await result.current.exportAll()).csv);
    if (!table.ok) throw new Error('unreadable');
    const at = (name: string) => table.value.headers.indexOf(name);
    const points = table.value.rows.find((row) => row.cells[at('id')] === 'points');
    expect(points?.cells[at('amount')]).toBe('-500');
  });
});
