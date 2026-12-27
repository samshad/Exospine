import { listTaxFilings } from '@/db/tax';
import type { BookId, CivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED } from './helpers/render-app';
import { taxFiling } from './helpers/tax-filing-seed';

describe('the Tax Filing seed', () => {
  it('stores several filings in one app database: any Book, label and dates', async () => {
    const started = await memoryStart([
      ...ONBOARDED,
      taxFiling('all-books'),
      taxFiling('one-book', { bookId: 'shop' as BookId }),
      taxFiling('labelled', { taxLabel: 'Sales tax' }),
      taxFiling('custom', {
        periodStart: '2026-12-01' as CivilDate,
        periodEnd: '2027-01-31' as CivilDate,
      }),
    ])();
    if (started.kind !== 'ready') throw new Error('not ready');
    const read = await listTaxFilings(started.database.client);
    expect(read.map((f) => [f.id, f.periodStart, f.periodEnd, f.bookId, f.taxLabel])).toEqual([
      ['all-books', '2026-07-01', '2026-09-30', null, null],
      ['labelled', '2026-07-01', '2026-09-30', null, 'Sales tax'],
      ['one-book', '2026-07-01', '2026-09-30', 'shop', null],
      ['custom', '2026-12-01', '2027-01-31', null, null],
    ]);
  });
});
