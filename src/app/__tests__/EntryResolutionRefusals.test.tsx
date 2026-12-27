import {
  accountStatement,
  bookSeed,
  categorySeed,
  entrySeed,
  testAccount,
  testBook,
  testCategory,
  testEntry,
  testTransfer,
} from '@/db/testing';
import type { AccountId, BookId, CategoryId, CivilDate, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const upcoming = (over = {}) =>
  testEntry({
    id: 'w1' as EntryId,
    title: 'Rent',
    status: 'scheduled',
    occurredOn: '2026-12-10' as CivilDate,
    dueOn: '2026-12-10' as CivilDate,
    scheduleKind: 'upcoming',
    ...over,
  });

const parent = testCategory({ id: 'par' as CategoryId, name: 'Home costs' });
const archivedSub = testCategory({
  id: 'sub' as CategoryId,
  name: 'Old sub',
  parentId: parent.id,
  isArchived: true,
});
const archivedBook = testBook({ id: 'biz' as BookId, name: 'Studio', isArchived: true });

const refusals = [
  [
    'Book',
    "Couldn't pay. Its book is archived.",
    [
      ...bookSeed([archivedBook]),
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: ['biz'] },
      ...entrySeed([upcoming({ bookId: archivedBook.id })]),
    ],
  ],
  [
    'Subcategory',
    "Couldn't pay. Its subcategory is archived.",
    [
      ...categorySeed([parent, archivedSub]),
      ...entrySeed([upcoming({ categoryId: parent.id, subcategoryId: archivedSub.id })]),
    ],
  ],
] as const;

describe('editor refusals and races', () => {
  it.each(refusals)(
    'refuses Mark paid for an archived %s and writes nothing (story 46)',
    async (_name, text, seed) => {
      const { user, rows } = openSchedule('/entries/w1', seed);
      const dialog = await editor('Edit entry');
      await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
      expect(await screen.findByText(text)).toBeVisible();
      expect(await rows()).toMatchObject([{ status: 'scheduled' }]);
    },
  );

  it('refuses Mark paid on a Transfer whose other half is on an archived Book (story 46)', async () => {
    const chq = accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' }));
    const [out, into] = testTransfer('tg', 'default' as AccountId, 'chq' as AccountId, {
      title: 'Float',
      status: 'scheduled',
      occurredOn: '2026-12-10' as CivilDate,
      dueOn: '2026-12-10' as CivilDate,
      scheduleKind: 'upcoming',
    });
    const seed = [
      ...bookSeed([archivedBook]),
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: ['biz'] },
      chq,
      ...entrySeed([out, { ...into, bookId: archivedBook.id }]),
    ];
    const { user, rows } = openSchedule('/entries/tg-out', seed);
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText('Amount');
    await user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    expect(await screen.findByText("Couldn't pay. Its book is archived.")).toBeVisible();
    expect(await rows()).toMatchObject([{ status: 'scheduled' }, { status: 'scheduled' }]);
  });

  it('says Already skipped. when it was skipped elsewhere meanwhile (story 47)', async () => {
    const { user, write } = openSchedule('/entries/w1', entrySeed([upcoming()]));
    const dialog = await editor('Edit entry');
    await write("UPDATE entries SET status = 'skipped' WHERE id = 'w1'");
    await user.click(within(dialog).getByRole('button', { name: 'Skip' }));
    await closed('Edit entry');
    expect(await screen.findByText('Already skipped.')).toBeVisible();
  });
});
