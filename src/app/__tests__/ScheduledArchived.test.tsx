import { bookSeed, categorySeed, entrySeed, testBook, testCategory, testEntry } from '@/db/testing';
import type { BookId, CategoryId, CivilDate, EntryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const waiting = (over = {}) =>
  testEntry({
    id: 'a' as EntryId,
    title: 'Rent',
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: '2026-12-10' as CivilDate,
    dueOn: '2026-12-10' as CivilDate,
    ...over,
  });

const parent = testCategory({ id: 'par' as CategoryId, name: 'Home costs' });
const archivedSub = testCategory({
  id: 'sub' as CategoryId,
  name: 'Old sub',
  parentId: parent.id,
  isArchived: true,
});
const archivedBook = testBook({ id: 'biz' as BookId, name: 'Studio' });

const cases = [
  [
    'book',
    'Archived book',
    [
      ...bookSeed([archivedBook]),
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: ['biz'] },
      ...entrySeed([waiting({ bookId: archivedBook.id })]),
    ],
  ],
  [
    'subcategory',
    'Archived subcategory',
    [
      ...categorySeed([parent, archivedSub]),
      ...entrySeed([waiting({ categoryId: parent.id, subcategoryId: archivedSub.id })]),
    ],
  ],
] as const;

describe('Scheduled rows blocked by an archived Book or Subcategory', () => {
  it.each(cases)(
    'marks the row and refuses Pay now and Skip for an archived %s, writing nothing (stories 73, 74)',
    async (name, marker, seed) => {
      const { user, rows } = openSchedule('/entries/scheduled', seed);
      expect(await screen.findByText(marker)).toBeVisible();
      const item = screen.getByRole('button', { name: /Rent/ }).closest('li');
      if (item === null) throw new Error('no row');
      await user.click(within(item).getByRole('button', { name: 'Pay now' }));
      expect(await screen.findByText(`Couldn't pay. Its ${name} is archived.`)).toBeVisible();
      await user.click(within(item).getByRole('button', { name: 'Skip' }));
      expect(await screen.findByText(`Couldn't skip. Its ${name} is archived.`)).toBeVisible();
      expect(await rows()).toMatchObject([{ id: 'a', status: 'scheduled' }]);
    },
  );
});
