import {
  bookSeed,
  categorySeed,
  savedTitleSeed,
  testBook,
  testCategory,
  testSavedTitle,
} from '@/db/testing';
import type {
  BookId,
  Category,
  CategoryId,
  DeleteTarget,
  SavedTitle,
  SavedTitleId,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  account,
  entryTarget,
  itemRow,
  lunch,
  NOW,
  renderBin,
  transferTarget,
} from './helpers/bin-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const BIN = 'SELECT title FROM recently_deleted ORDER BY title';
const ACCOUNT_OF = (id: string) => `SELECT account_id FROM entries WHERE id = '${id}'`;
const at = NOW - 1000;
const closed = (id: string, name: string, currency = 'CAD') => account(id, name, true, currency);

async function restore(user: ReturnType<typeof renderBin>['user'], title: string) {
  await user.click(within(await itemRow(title)).getByRole('button', { name: 'Restore' }));
}

describe('Restore conflicts', () => {
  it('opens Account is closed, offers open same-currency Accounts and preselects Cash', async () => {
    const { user, rows } = renderBin(
      [{ group: 'a', at, targets: [entryTarget(lunch('e1', { accountId: 'old' as never }))] }],
      [closed('old', 'Old'), account('usd', 'Dollars', false, 'USD')],
    );
    await restore(user, 'Lunch e1');
    const dialog = await screen.findByRole('dialog', { name: 'Account is closed' });
    const picker = within(dialog).getByRole('combobox');
    expect(picker).toHaveTextContent('Cash · CAD');
    await user.click(picker);
    expect(await screen.findByRole('option', { name: 'Chequing · CAD' })).toBeVisible();
    expect(screen.queryByRole('option', { name: /Dollars/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Old/ })).toBeNull();
    await user.click(screen.getByRole('option', { name: 'Chequing · CAD' }));
    await user.click(within(dialog).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ACCOUNT_OF('e1'))).toEqual([{ account_id: 'chq' }]);
  });

  it('does not let a restored stopped entry sit waiting on a closed Account (story 120)', async () => {
    const stopped = lunch('e1', {
      accountId: 'old' as never,
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: '2027-01-05' as never,
    });
    const { user, rows } = renderBin(
      [{ group: 'a', at, targets: [entryTarget(stopped)] }],
      [closed('old', 'Old')],
    );
    await restore(user, 'Lunch e1');
    const dialog = await screen.findByRole('dialog', { name: 'Account is closed' });
    await user.click(within(dialog).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows("SELECT account_id, status FROM entries WHERE id = 'e1'")).toEqual([
      { account_id: 'default', status: 'scheduled' },
    ]);
  });

  it('keeps the item when the Account is closed dialog is cancelled', async () => {
    const { user, rows } = renderBin(
      [{ group: 'a', at, targets: [entryTarget(lunch('e1', { accountId: 'old' as never }))] }],
      [closed('old', 'Old')],
    );
    await restore(user, 'Lunch e1');
    const dialog = await screen.findByRole('dialog', { name: 'Account is closed' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await rows(BIN)).toEqual([{ title: 'Lunch e1' }]);
  });

  it('refuses with one OK when no open Account has the currency', async () => {
    const { user, rows } = renderBin(
      [
        {
          group: 'a',
          at,
          targets: [
            entryTarget(lunch('e1', { accountId: 'oldusd' as never, currency: 'USD' as never })),
          ],
        },
      ],
      [closed('oldusd', 'Old dollars', 'USD')],
    );
    await restore(user, 'Lunch e1');
    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore entry' });
    expect(
      within(dialog).getByText(
        'The account for this entry is closed, and there is no open account in the same currency to move it to. Add an account in USD, then try again.',
      ),
    ).toBeVisible();
    expect(within(dialog).getAllByRole('button')).toHaveLength(1);
    await user.click(within(dialog).getByRole('button', { name: 'OK' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await rows(BIN)).toEqual([{ title: 'Lunch e1' }]);
  });

  it('words the refusal for a Balance Correction on a closed Account on its own', async () => {
    const correction = lunch('e1', { accountId: 'old' as never, kind: 'balance-correction' });
    const { user } = renderBin(
      [{ group: 'a', at, targets: [entryTarget(correction)] }],
      [closed('old', 'Old')],
    );
    await restore(user, 'Lunch e1');
    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore entry' });
    expect(
      within(dialog).getByText(
        "A closed account's balance can't change, so this correction can't be restored.",
      ),
    ).toBeVisible();
    expect(within(dialog).getAllByRole('button')).toHaveLength(1);
  });

  it('refuses a Transfer with both accounts closed, with the spec body', async () => {
    const { user, rows } = renderBin(
      [{ group: 'a', at, targets: [transferTarget('Old', 'Older', 'old', 'older')] }],
      [closed('old', 'Old'), closed('older', 'Older')],
    );
    await restore(user, 'Old → Older');
    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore transfer' });
    expect(
      within(dialog).getByText(
        'Both accounts for this transfer are closed, so neither half can be restored.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'OK' }));
    expect(await rows(BIN)).toEqual([{ title: 'Old → Older' }]);
  });

  it('refuses a Transfer with one closed half and keeps it', async () => {
    const { user, rows } = renderBin(
      [{ group: 'a', at, targets: [transferTarget('Chequing', 'Old', 'chq', 'old')] }],
      [closed('old', 'Old')],
    );
    await restore(user, 'Chequing → Old');
    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore transfer' });
    expect(within(dialog).getByText(/One account for this transfer is closed/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'OK' }));
    expect(await rows(BIN)).toEqual([{ title: 'Chequing → Old' }]);
  });

  it('restores the rest with Restore all and says how many stayed', async () => {
    const { user, rows } = renderBin(
      [
        {
          group: 'g',
          at,
          targets: [
            entryTarget(lunch('e1')),
            entryTarget(lunch('e2', { accountId: 'old' as never })),
          ],
        },
      ],
      [closed('old', 'Old')],
    );
    await user.click(await screen.findByRole('button', { name: 'Restore all' }));
    expect(
      await screen.findByText(
        '1 entry restored. 1 entry stayed in Recently Deleted because it cannot be restored yet. Restore it on its own to see why.',
      ),
    ).toBeVisible();
    expect(await rows(BIN)).toEqual([{ title: 'Lunch e2' }]);
  });

  describe('Categories and Books', () => {
    const id = (value: string) => value as CategoryId;
    const food = testCategory({ id: id('food'), name: 'Food' });
    const pizza = testCategory({ id: id('pizza'), name: 'Pizza', parentId: id('food') });
    const studio = testBook({ id: 'studio' as BookId, name: 'Studio' });
    const categoryTarget = (
      category = food,
      subcategories: readonly Category[] = [],
      savedTitles: readonly SavedTitle[] = [],
    ): DeleteTarget => ({ type: 'category', category, subcategories, savedTitles, limits: [] });

    it('refuses a Category whose name a live one now holds', async () => {
      const { user, rows } = renderBin(
        [{ group: 'a', at, targets: [categoryTarget()] }],
        categorySeed([testCategory({ id: id('food2'), name: ' food ' })]),
      );
      await restore(user, 'Food');
      const dialog = await screen.findByRole('dialog', { name: 'Name already in use' });
      expect(
        within(dialog).getByText('Rename the existing category first, then restore this one.'),
      ).toBeVisible();
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
      await user.click(within(dialog).getByRole('button', { name: 'OK' }));
      expect(await rows(BIN)).toEqual([{ title: 'Food' }]);
    });

    it('refuses a Subcategory whose name its parent already holds, and a Book likewise', async () => {
      const { user } = renderBin(
        [
          { group: 'a', at, targets: [categoryTarget(pizza)] },
          { group: 'b', at, targets: [{ type: 'book', book: studio }] },
        ],
        [
          ...categorySeed([
            food,
            testCategory({ id: id('pie'), name: 'pizza', parentId: food.id }),
          ]),
          ...bookSeed([testBook({ id: 'other' as BookId, name: 'STUDIO' })]),
        ],
      );
      await restore(user, 'Pizza');
      const dialog = await screen.findByRole('dialog', { name: 'Name already in use' });
      expect(within(dialog).getByText(/Rename the existing subcategory first/)).toBeVisible();
      await user.click(within(dialog).getByRole('button', { name: 'OK' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      await restore(user, 'Studio');
      const bookDialog = await screen.findByRole('dialog', { name: 'Name already in use' });
      expect(within(bookDialog).getByText(/Rename the existing book first/)).toBeVisible();
    });

    it('refuses a Subcategory whose main Category is in Recently Deleted or gone', async () => {
      const { user, rows } = renderBin([
        { group: 'a', at, targets: [categoryTarget(food)] },
        { group: 'b', at, targets: [categoryTarget(pizza)] },
      ]);
      await restore(user, 'Pizza');
      const dialog = await screen.findByRole('dialog', { name: 'Category is in Recently Deleted' });
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
      await user.click(within(dialog).getByRole('button', { name: 'OK' }));
      await user.click(
        within(await itemRow('Food')).getByRole('button', { name: 'Delete forever' }),
      );
      await user.click(await screen.findByRole('button', { name: 'Delete forever' }));
      await waitFor(() => {
        expect(screen.queryByRole('listitem', { name: 'Food' })).toBeNull();
      });
      await restore(user, 'Pizza');
      await screen.findByRole('dialog', { name: 'Category is gone' });
      expect(await rows(BIN)).toEqual([{ title: 'Pizza' }]);
    });

    it('badges a Subcategory and says what came back for each kind', async () => {
      const { user, rows } = renderBin(
        [
          { group: 'a', at, targets: [categoryTarget(pizza)] },
          {
            group: 'b',
            at,
            targets: [categoryTarget(testCategory({ id: id('rent'), name: 'Rent' }))],
          },
          { group: 'c', at, targets: [{ type: 'book', book: studio }] },
        ],
        categorySeed([food]),
      );
      expect(within(await itemRow('Pizza')).getByText('Subcategory')).toBeVisible();
      expect(within(await itemRow('Rent')).getByText('Category')).toBeVisible();
      await restore(user, 'Pizza');
      expect(await screen.findByText('Subcategory restored')).toBeVisible();
      await restore(user, 'Rent');
      expect(await screen.findByText('Category restored')).toBeVisible();
      await restore(user, 'Studio');
      expect(await screen.findByText('Book restored')).toBeVisible();
      expect(await rows(BIN)).toEqual([]);
      expect(await rows("SELECT id FROM books WHERE id = 'studio'")).toEqual([{ id: 'studio' }]);
    });

    it('lists a Category contents, then restores it and skips a Saved Title a live one holds', async () => {
      const mine = testSavedTitle({
        id: 't1' as SavedTitleId,
        pattern: 'Coffee',
        categoryId: food.id,
      });
      const kept = testSavedTitle({
        id: 't2' as SavedTitleId,
        pattern: 'Tea',
        categoryId: food.id,
      });
      const live = testCategory({ id: id('live'), name: 'Live' });
      const { user, rows } = renderBin(
        [{ group: 'a', at, targets: [categoryTarget(food, [pizza], [mine, kept])] }],
        [
          ...categorySeed([live]),
          ...savedTitleSeed([
            testSavedTitle({ id: 'x' as SavedTitleId, pattern: 'coffee', categoryId: live.id }),
          ]),
        ],
      );
      await user.click(within(await itemRow('Food')).getByRole('button', { name: /Food/ }));
      const dialog = await screen.findByRole('dialog', { name: 'Food' });
      expect(
        within(dialog)
          .getAllByRole('listitem')
          .map((li) => li.textContent),
      ).toEqual(['Pizza', 'Coffee', 'Tea']);
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(await rows(BIN)).toEqual([{ title: 'Food' }]);
      await user.click(within(await itemRow('Food')).getByRole('button', { name: /Food/ }));
      await user.click(
        within(await screen.findByRole('dialog', { name: 'Food' })).getByRole('button', {
          name: 'Restore',
        }),
      );
      expect(await screen.findByText('Category restored')).toBeVisible();
      expect(await rows('SELECT id FROM saved_titles ORDER BY id')).toEqual([
        { id: 't2' },
        { id: 'x' },
      ]);
      expect(
        await rows("SELECT id FROM categories WHERE id IN ('food', 'pizza') ORDER BY id"),
      ).toEqual([{ id: 'food' }, { id: 'pizza' }]);
    });

    it('shows no contents dialog for a Category with nothing in it', async () => {
      const { user } = renderBin([{ group: 'a', at, targets: [categoryTarget()] }]);
      expect(within(await itemRow('Food')).queryByRole('button', { name: /Food/ })).toBeNull();
      await restore(user, 'Food');
      expect(await screen.findByText('Category restored')).toBeVisible();
    });
  });

  describe('Failed restores (ADR 0024)', () => {
    it('shows the failure text when the restore was not kept, for one item and Restore all', async () => {
      const { user, stop } = renderBin([
        { group: 'g', at, targets: [entryTarget(lunch('e1')), entryTarget(lunch('e2'))] },
      ]);
      await itemRow('Lunch e1');
      stop();
      await restore(user, 'Lunch e1');
      expect(await screen.findByText(/^Could not restore: /)).toBeVisible();
      await user.click(screen.getByRole('button', { name: 'Restore all' }));
      expect(await screen.findAllByText(/^Could not restore: /)).toHaveLength(2);
    });

    const breakWrites = (rows: (sql: string) => Promise<unknown>) =>
      rows('ALTER TABLE delete_markers RENAME TO gone');

    it('keeps a retrying restore out of the toasts, for one item and for Restore all', async () => {
      const { user, rows } = renderBin([
        { group: 'g', at, targets: [entryTarget(lunch('e1')), entryTarget(lunch('e2'))] },
      ]);
      await itemRow('Lunch e1');
      await breakWrites(rows);
      await restore(user, 'Lunch e1');
      expect(await screen.findByText('Could not save your changes. Retrying…')).toBeVisible();
      await user.click(screen.getByRole('button', { name: 'Restore all' }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Restore all' })).toBeEnabled();
      });
      expect(screen.queryByText(/Could not restore/)).toBeNull();
    });
  });
});
