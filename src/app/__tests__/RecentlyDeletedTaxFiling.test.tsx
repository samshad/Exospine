import { saveKeys, useRestoreItem, useTaxFilings } from '@/db';
import { createBookStatement } from '@/db/repositories/books-repository';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { wrapperFor } from '@/db/testing';
import { openBinDatabase } from '@/db/testing/bin-fixture';
import { testTaxFiling } from '@/db/testing/tax-filing-fixture';
import {
  type Book,
  type BookId,
  buildDeleteBundle,
  type CivilDate,
  type DeleteTarget,
  utcMillis,
} from '@/domain';
import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { itemRow, NOW, renderBin } from './helpers/bin-app';
import { startClock } from './helpers/schedule-app';
import { taxFiling } from './helpers/tax-filing-seed';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const studio: Book = {
  id: 'studio' as BookId,
  name: 'Design Studio',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: false,
};
const q1 = testTaxFiling('q1', {
  periodStart: '2026-01-01' as CivilDate,
  periodEnd: '2026-03-31' as CivilDate,
  filedOn: '2026-04-15' as CivilDate,
  bookId: studio.id,
});
const target: DeleteTarget = { type: 'tax-filing', filing: q1, bookName: studio.name };
const DELETED = [{ group: 'g', at: NOW - 1000, targets: [target] }];
const BOOK = createBookStatement(studio, utcMillis(1));
const TITLE = 'Q1 2026 · Design Studio';

describe('Recently Deleted: a deleted Tax Filing (stories 82 to 84)', () => {
  it('shows the badge and the title, and restores the filing', async () => {
    const { user, rows } = renderBin(DELETED, [BOOK]);
    const row = await itemRow(TITLE);
    expect(within(row).getByText('Tax Filing')).toBeVisible();

    await user.click(within(row).getByRole('button', { name: 'Restore' }));

    expect(await screen.findByText('Tax Filing restored')).toBeVisible();
    await waitFor(async () => {
      expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
    });
    expect(await rows('SELECT id, period_start, book_id FROM tax_filings')).toEqual([
      { id: 'q1', period_start: '2026-01-01', book_id: 'studio' },
    ]);
  });

  it('refuses a restore while the same return is on record, and keeps the item (story 84)', async () => {
    const again = taxFiling('again', {
      periodStart: q1.periodStart,
      periodEnd: q1.periodEnd,
      bookId: studio.id,
    });
    const { user, rows } = renderBin(DELETED, [BOOK, again]);
    await user.click(within(await itemRow(TITLE)).getByRole('button', { name: 'Restore' }));

    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore tax filing' });
    expect(
      within(dialog).getByText(
        'Q1 2026 is already marked as filed. Unmark that filing first, then restore this one.',
      ),
    ).toBeVisible();
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([{ id: 'g:q1' }]);
    expect(await rows('SELECT id FROM tax_filings')).toEqual([{ id: 'again' }]);
  });

  it('reads the filings again after a restore (rule 15)', async () => {
    const database = await openBinDatabase();
    await database.tracker.write(saveKeys.preference('seed-filing'), [
      BOOK,
      ...deleteBundleStatements(buildDeleteBundle([target], utcMillis(20), 'g1')),
    ]);
    const { result } = renderHook(() => ({ filings: useTaxFilings(), restore: useRestoreItem() }), {
      wrapper: wrapperFor(database),
    });
    await waitFor(() => {
      expect(result.current.filings.data).toEqual([]);
    });

    const outcome = await act(() => result.current.restore.mutateAsync({ itemId: 'g1:q1' }));

    expect(outcome).toEqual({ kind: 'restored' });
    await waitFor(() => {
      expect(result.current.filings.data?.map((filing) => filing.id)).toEqual(['q1']);
    });
  });
});
