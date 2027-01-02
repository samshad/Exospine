/** A Merge through the search moves the Entries to the picked Category and to no other (#988). */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { afterMove, openMergeEditor } from './helpers/category-merge-search';
import { choice, entryForm, onToday } from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', () => ({
  deviceNow: () => Date.now(),
  deviceTimeZone: () => 'UTC',
}));

onToday();

const SIX = [{ n: 6, total: 6300 }];
const mergeDialogs = () => screen.queryByRole('dialog', { name: /^Merge / });

describe('Merge through "Search categories"', () => {
  it('a main Category found by a Subcategory word gets every Entry, also after a Reload (R19)', async () => {
    const merge = await openMergeEditor('cat-pets');
    await merge.startMerge();
    await merge.search('haircut');
    expect(merge.rows()).toEqual(['Personal Care']);
    await merge.tap('Personal Care');
    await merge.confirm('Personal Care');
    const moved = afterMove({
      p1: ['cat-personal-care', null],
      p2: ['cat-personal-care', 'cat-pets-vet'],
    });
    await waitFor(async () => {
      expect(await merge.entriesOf()).toEqual(moved);
    });
    expect(await merge.totals()).toEqual(SIX);

    merge.reload('/settings/categories');
    expect(await screen.findByRole('link', { name: 'Personal Care' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Pets' })).toBeNull();

    merge.reload('/entries/p2');
    const form = await entryForm('Edit entry');
    expect(choice(form).chosen()).toEqual(['Personal Care']);
    expect(choice(form).chosenSubcategory()).toEqual(['Vet']);
    expect(await merge.entriesOf()).toEqual(moved);
  });

  it.each([
    {
      by: 'its own words',
      text: 'hairdresser',
      target: 'Personal Care → Haircut and salon',
      pair: ['cat-personal-care', 'cat-personal-care-haircut-and-salon'] as const,
      shown: ['Personal Care', 'Haircut and salon'],
    },
    {
      by: 'the words of its main Category',
      text: 'housing',
      target: 'Housing → Mortgage payment',
      pair: ['cat-housing', 'cat-housing-mortgage-payment'] as const,
      shown: ['Housing', 'Mortgage payment'],
    },
  ])(
    'a Subcategory found by $by gets the Entries of the merged one only (R19)',
    async ({ text, target, pair, shown }) => {
      const merge = await openMergeEditor('cat-pets-vet');
      await merge.startMerge();
      await merge.search(text);
      await merge.tap(target);
      await merge.confirm(target);
      const moved = afterMove({ p2: pair });
      await waitFor(async () => {
        expect(await merge.entriesOf()).toEqual(moved);
      });
      expect(await merge.totals()).toEqual(SIX);

      merge.reload('/entries/p2');
      const form = await entryForm('Edit entry');
      expect([choice(form).chosen(), choice(form).chosenSubcategory()]).toEqual(
        shown.map((name) => [name]),
      );
      expect(await merge.entriesOf()).toEqual(moved);
    },
  );

  it('"housing" shows every row under Housing and Student housing, in list order (R19)', async () => {
    const merge = await openMergeEditor('cat-pets-vet');
    await merge.startMerge();
    await merge.search('housing');
    expect(merge.rows()).toEqual([
      ...[
        'Rent',
        'Mortgage payment',
        'Property tax',
        'Home insurance',
        'Condo or strata fees',
        'Retirement or care home',
        'Moving',
        'Storage',
      ].map((sub) => `Housing → ${sub}`),
      'Education → Student housing',
    ]);
    expect(merge.status()).toBe('9 categories found');
  });

  it('a pick that is cancelled leaves all as it was, and the next pick counts (R19)', async () => {
    const merge = await openMergeEditor('cat-pets');
    await merge.startMerge();
    await merge.search('haircut');
    await merge.tap('Personal Care');
    // The dialog keeps no picked row: a tap goes on to the question at once.
    const question = await merge.confirmOf('Personal Care');
    expect(
      within(question).getByText(
        'Every entry in Pets moves to Personal Care, and Pets is removed.',
      ),
    ).toBeVisible();
    await merge.user.click(within(question).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(mergeDialogs()).toBeNull();
    });
    expect(await merge.entriesOf()).toEqual(afterMove({}));
    expect(await merge.query("SELECT name FROM categories WHERE id = 'cat-pets'")).toEqual([
      { name: 'Pets' },
    ]);

    await merge.startMerge();
    expect(merge.field()).toHaveValue('');
    await merge.search('dentist');
    expect(merge.rows()).toEqual(['Health']);
    await merge.tap('Health');
    await merge.confirm('Health');
    await waitFor(async () => {
      expect(await merge.entriesOf()).toEqual(
        afterMove({ p1: ['cat-health', null], p2: ['cat-health', 'cat-pets-vet'] }),
      );
    });
  });

  it('Business Costs is found without a business Book and the Merge into it is stored (R22)', async () => {
    const merge = await openMergeEditor('cat-pets');
    await merge.startMerge();
    expect(merge.rows()).toContain('Business Costs');
    await merge.search('advertising');
    expect(merge.rows()).toEqual(['Business Costs']);
    expect(merge.status()).toBe('1 category found');
    await merge.tap('Business Costs');
    await merge.confirm('Business Costs');
    await waitFor(async () => {
      expect(await merge.entriesOf()).toEqual(
        afterMove({
          p1: ['cat-business-costs', null],
          p2: ['cat-business-costs', 'cat-pets-vet'],
        }),
      );
    });
    expect(await merge.totals()).toEqual(SIX);
  });

  it('a Reload with typed text merges nothing and the search opens empty (R19)', async () => {
    const merge = await openMergeEditor('cat-pets');
    await merge.startMerge();
    await merge.search('haircut');
    expect(merge.rows()).toEqual(['Personal Care']);
    merge.reload();
    await screen.findByLabelText('Category name');
    expect(screen.getByLabelText('Category name')).toHaveValue('Pets');
    expect(await merge.entriesOf()).toEqual(afterMove({}));
    await merge.startMerge();
    expect(merge.field()).toHaveValue('');
    expect(merge.rows()).toContain('Health');
  });

  it('Enter in the search merges nothing and the dialog stays (R19)', async () => {
    const merge = await openMergeEditor('cat-pets');
    await merge.startMerge();
    await merge.search('haircut{Enter}');
    await new Promise((done) => setTimeout(done, 300));
    expect(screen.queryByRole('dialog', { name: /^Merge into/ })).toBeNull();
    expect(merge.field()).toHaveValue('haircut');
    expect(merge.rows()).toEqual(['Personal Care']);
    expect(await merge.entriesOf()).toEqual(afterMove({}));
    await merge.tap('Personal Care');
    expect(await merge.confirmOf('Personal Care')).toBeVisible();
  });

  it('Escape empties the search first, the next one closes only this dialog (R19)', async () => {
    const merge = await openMergeEditor('cat-pets');
    await merge.startMerge();
    const all = merge.rows();
    await merge.search('haircut');
    await merge.user.keyboard('{Escape}');
    expect(merge.field()).toHaveValue('');
    expect(merge.rows()).toEqual(all);
    await merge.search('dentist');
    await merge.user.keyboard('{Escape}');
    await merge.user.keyboard('{Escape}');
    await waitFor(() => {
      expect(mergeDialogs()).toBeNull();
    });
    expect(screen.getByRole('dialog', { name: 'Edit category' })).toBeVisible();
    expect(await merge.entriesOf()).toEqual(afterMove({}));
    await merge.startMerge();
    expect(merge.field()).toHaveValue('');
    expect(merge.rows()).toEqual(all);
  });
});
