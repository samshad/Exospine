/**
 * "Not sure" typed in the lists without a last row: the Subcategory "Not sure" is found by its name
 * (#967, R2, R19, R20). The full list has one under Other Expense and one under Other Income.
 */
import { waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { editor, openNew, type } from './helpers/budget-categories';
import { openHistory, openWatch } from './helpers/budget-watch';
import { ENTRIES, openAt, openPanel } from './helpers/category-filter';
import {
  loaded,
  openLimits,
  search,
  shown,
  status as limitsStatus,
} from './helpers/category-limits-search';
import { openMergeEditor } from './helpers/category-merge-search';
import { FULL_PERSON, onToday } from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const ONE = '1 category found';

describe('"not sure" finds the Subcategory "Not sure" by its name (R2)', () => {
  it.each([
    { merged: 'a main Category', id: 'cat-pets', target: 'Other Expense' },
    { merged: 'a Subcategory', id: 'cat-pets-vet', target: 'Other Expense → Not sure' },
  ])('in the Merge dialog of $merged (R19)', async ({ id, target }) => {
    const merge = await openMergeEditor(id);
    await merge.startMerge();
    await merge.search('not sure');

    expect(merge.rows()).toEqual([target]);
    expect(merge.status()).toBe(ONE);
  });

  it('in the filters of the Entries page (R19)', async () => {
    const panel = await openPanel(openAt('/entries', [...FULL_PERSON, ...ENTRIES]));
    await panel.type('not sure');

    expect(panel.expense()).toEqual(['Other Expense']);
    expect(panel.income()).toEqual(['Other Income']);
    expect(panel.status()).toBe('2 categories found');
  });

  it('in the Categories of a Budget (R20)', async () => {
    const app = await openNew(FULL_PERSON, 'Only selected');
    await type(app, 'not sure');

    await waitFor(() => {
      expect(editor.status()).toBe(ONE);
    });
    expect(editor.rows()).toEqual(['Other Expense', 'Not sure']);
  });

  it('on the Category Limits page (R20)', async () => {
    const app = openLimits(FULL_PERSON);
    await loaded();
    await search(app, 'not sure');

    expect(shown()).toEqual(['Other Expense: No limit', '> Not sure: No limit']);
    expect(limitsStatus()).toBe(ONE);
  });

  it('in the watch list of a Budget (R19)', async () => {
    const app = openHistory(FULL_PERSON);
    const dialog = await openWatch(app);
    await dialog.type('not sure');

    expect(dialog.rows()).toEqual(['Other Expense']);
    expect(dialog.status()).toBe(ONE);
  });
});
