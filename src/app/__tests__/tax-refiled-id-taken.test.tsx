// @vitest-environment jsdom
/** A period filed again when the old filing's id belongs to a live one (#706). */
import { bookSeed, entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId, MinorUnits, TaxFilingId } from '@/domain';
import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import {
  type App,
  closed,
  CONSULTING,
  markButton,
  open,
  press,
  refresh,
} from './helpers/tax-filing-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const go = async (app: App, path: string) => {
  await act(() => app.router.navigate(path));
  await refresh();
};

const file = async (app: App, book: string) => {
  await go(app, `/reports/tax?period=2026-Q3&book=${book}`);
  await app.user.click(await markButton());
  await press(app, 'Mark Filed');
};

const filings = (app: App) =>
  app.run('SELECT id, book_id FROM tax_filings ORDER BY book_id') as Promise<
    { id: string; book_id: string | null }[]
  >;

/** Shop filed, paid and unmarked, then filed again as the only business Book, then not alone. */
async function oldIdTaken() {
  const app = open('/reports/tax?period=2026-Q3&book=shop', { seed: bookSeed([CONSULTING]) });
  await app.user.click(await markButton());
  await press(app, 'Mark Filed');
  await closed();
  const [first] = await filings(app);
  const old = first?.id as TaxFilingId;
  await app.controlled.write(
    entrySeed([
      testEntry({
        id: 'paid' as EntryId,
        kind: 'tax-settlement',
        categoryId: null,
        accountId: 'biz' as never,
        bookId: 'shop' as never,
        amount: 500 as MinorUnits,
        occurredOn: '2026-10-28' as CivilDate,
        taxFilingId: old,
      }),
    ]),
  );
  await refresh();
  await app.user.click(await screen.findByRole('button', { name: 'Unmark, Q3 2026, Shop' }));
  await screen.findByText('Filing unmarked.');
  await app.controlled.write([{ sql: "DELETE FROM books WHERE id = 'consulting'", params: [] }]);
  await refresh();
  await file(app, 'all');
  await closed();
  expect(await filings(app)).toEqual([{ id: old, book_id: null }]);
  await app.controlled.write(bookSeed([CONSULTING]));
  await refresh();
  return { app, old };
}

it('files the period for one Book under a new id, and a Restore overwrites nothing', async () => {
  const { app, old } = await oldIdTaken();

  await file(app, 'shop');
  await closed();

  const both = await filings(app);
  expect(both).toHaveLength(2);
  expect(both[0]).toEqual({ id: old, book_id: null });
  expect(both[1]?.book_id).toBe('shop');
  expect(both[1]?.id).not.toBe(old);

  await go(app, '/settings/recently-deleted');
  await app.user.click(await screen.findByRole('button', { name: 'Restore' }));
  const dialog = await screen.findByRole('dialog', { name: 'Cannot restore tax filing' });
  expect(
    within(dialog).getByText(
      'Q3 2026 is already marked as filed. Unmark that filing first, then restore this one.',
    ),
  ).toBeVisible();
  expect(await filings(app)).toEqual(both);
  expect(await app.run("SELECT tax_filing_id FROM entries WHERE id = 'paid'")).toEqual([
    { tax_filing_id: old },
  ]);
});
