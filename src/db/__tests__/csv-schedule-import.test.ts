/** #714: only a Balance Correction loses its schedule; every other Entry keeps every field of it. */
import { type CivilDate, type CurrencyCode, utcMillis } from '@/domain';
import { buildImportPlan, detectCsvFormat, encodeEntriesCsv, parseCsvText } from '@/domain/csv';
import { describe, expect, it } from 'vitest';

import { testAccount, testEntry } from '@/db/testing';

const SCHEDULE = {
  scheduleKind: 'repeating',
  dueOn: '2026-12-10' as CivilDate,
  repeatEvery: 2,
  repeatUnit: 'monthly',
  repeatEndOn: '2027-12-10' as CivilDate,
  nextOccurrenceCreated: true,
  seriesId: 'ser-1',
  seriesOn: '2026-11-10' as CivilDate,
  seriesDay: 10,
} as const;

describe('a CSV import of a Standard Entry with a schedule', () => {
  it('keeps every schedule field the export wrote', () => {
    const entry = testEntry({ ...SCHEDULE, categoryId: null });
    const csv = encodeEntriesCsv([
      { entry, account: testAccount(), category: null, subcategory: null, book: null },
    ]);
    const parsed = parseCsvText(csv);
    if (!parsed.ok) throw new Error('unreadable');
    let seq = 0;
    const plan = buildImportPlan({
      table: parsed.value,
      format: detectCsvFormat(parsed.value).format,
      existingBooks: [],
      existingAccounts: [testAccount()],
      existingCategories: [],
      existingEntryIds: new Set(),
      existingBudgets: [],
      existingGoals: [],
      mainCurrency: 'CAD' as CurrencyCode,
      now: utcMillis(9000),
      generateId: () => `gen-${String(++seq)}`,
    });
    expect(plan.skippedRows).toEqual([]);
    expect(plan.entriesToSave).toHaveLength(1);
    expect(plan.entriesToSave[0]).toMatchObject(SCHEDULE);
  });
});
