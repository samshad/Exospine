/** Around a pick in the category search of the Saved Title editor (#988). */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FULL_PERSON, OLD_PERSON, onToday, WITH_STUDIO } from './helpers/category-picker';
import { EDIT, kept, LIST, NEW, openEditor, row } from './helpers/saved-title-search';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const NOT_SURE = /^Not sure/;
const discard = () => screen.queryByRole('dialog', { name: 'Discard changes?' });
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

describe('Saved Title editor: around the category search', () => {
  it('says how many categories it found: one, several or none (R8)', async () => {
    const editor = await openEditor(NEW, FULL_PERSON);
    await editor.search('bonus');
    expect(editor.status()).toBe('1 category found');
    expect(editor.rows()).toEqual(['Bonus, in Salary']);
    await editor.search('drinks');
    expect(editor.status()).toBe('2 categories found');
    expect(editor.rows()).toHaveLength(2);
    await editor.search('downtown');
    expect(editor.status()).toBe('No categories found');
    expect(editor.rows()).toEqual([]);
  });

  it('shows 8 matches, then all 13 of both Kinds, "Not sure" not counted (R7, R8)', async () => {
    const editor = await openEditor(NEW, FULL_PERSON);
    await editor.search('insurance');
    expect(editor.status()).toBe('13 categories found');
    expect(editor.rows()).toHaveLength(9);
    expect(editor.rows().at(-1)).toBe('Show all 13 matches');
    await editor.choose('Category', 'Health');
    await editor.search('insurance');
    expect(editor.status()).toBe('13 categories found');
    await editor.tap('Show all 13 matches');
    const shown = editor.rows();
    expect(shown).toHaveLength(14);
    expect(shown.at(-1)).toMatch(NOT_SURE);
    expect(shown).toContain('Insurance payout, in Other Income');
    expect(shown).not.toContain('Business insurance, in Business Costs');
  });

  it.each([
    { chosen: 'Health', main: 'Other Expense', id: 'cat-other-expense' },
    { chosen: 'Salary', main: 'Other Income', id: 'cat-other-income' },
  ])(
    '"Not sure" comes only once $chosen is chosen, last, and stores $main (R12)',
    async ({ chosen, main, id }) => {
      const editor = await openEditor(NEW, FULL_PERSON);
      await editor.user.type(editor.title(), 'Corner Cafe');
      await editor.search('drinks');
      expect(editor.rows()).toHaveLength(2);
      expect(editor.rows().filter((name) => name.startsWith('Not sure'))).toEqual([]);
      await editor.choose('Category', chosen);
      await editor.search('drinks');
      expect(editor.rows()).toHaveLength(3);
      expect(editor.rows().at(-1)).toMatch(NOT_SURE);
      await editor.tap(NOT_SURE);
      expect(editor.pair()).toEqual([main, 'Not sure']);
      await editor.save();
      expect(await editor.stored()).toEqual([row('Corner Cafe', id, `${id}-not-sure`)]);
    },
  );

  it.each([
    { chosen: 'Health', main: 'Other Expense', id: 'cat-other-expense' },
    { chosen: 'Salary', main: 'Other Income', id: 'cat-other-income' },
  ])(
    'with the old 12 the last row reads "Not sure, use $main" and stores it (R11, R12)',
    async ({ chosen, main, id }) => {
      const editor = await openEditor(NEW, OLD_PERSON);
      await editor.user.type(editor.title(), 'Corner Cafe');
      await editor.choose('Category', chosen);
      await editor.search('haircut');
      expect(editor.status()).toBe('No categories found');
      expect(editor.rows()).toEqual([`Not sure, use ${main}`]);
      await editor.tap(`Not sure, use ${main}`);
      expect(editor.pair()).toEqual([main, 'None']);
      await editor.save();
      expect(await editor.stored()).toEqual([row('Corner Cafe', id, null)]);
    },
  );

  it('Enter in the search saves nothing and the editor stays open (R10)', async () => {
    const editor = await openEditor(NEW, FULL_PERSON);
    await editor.user.type(editor.title(), 'Corner Cafe');
    await editor.choose('Category', 'Health');
    await editor.search('dentist{Enter}');
    await new Promise((done) => setTimeout(done, 300));
    expect(editor.field()).toHaveValue('dentist');
    expect(editor.path()).toBe(NEW);
    expect(await editor.stored()).toEqual([]);
    await editor.save();
    expect(await editor.stored()).toEqual([row('Corner Cafe', 'cat-health', null)]);
  });

  it('Escape empties the search first, the next one closes the editor (R10)', async () => {
    const editor = await openEditor(NEW, FULL_PERSON, LIST);
    await editor.search('dentist');
    await editor.user.keyboard('{Escape}');
    expect(editor.field()).toHaveValue('');
    expect(editor.dialog()).toBeVisible();
    expect(editor.path()).toBe(NEW);
    expect(editor.rows()).toEqual([]);
    await editor.user.keyboard('{Escape}');
    await closed();
    expect(editor.path()).toBe(LIST);
  });

  it('typed search text alone is no change: Back leaves without asking (R10)', async () => {
    const editor = await openEditor(NEW, FULL_PERSON, LIST);
    await editor.search('dentist');
    expect(editor.rows()).toContain('Dentist, in Health');
    await editor.back();
    await closed();
    expect(editor.path()).toBe(LIST);
  });

  it('a picked match is a change: Back asks, Keep Editing keeps it (R6)', async () => {
    const editor = await openEditor(NEW, FULL_PERSON, LIST);
    await editor.search('dentist');
    await editor.tap('Dentist, in Health');
    await editor.back();
    const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
    await editor.user.click(within(prompt).getByRole('button', { name: /Keep Editing/ }));
    await waitFor(() => {
      expect(discard()).not.toBeInTheDocument();
    });
    expect(editor.pair()).toEqual(['Health', 'Dentist']);
    expect(editor.path()).toBe(NEW);
  });

  it('after a Reload the search is empty and the stored pair is shown (R10)', async () => {
    const editor = await openEditor(EDIT, [
      ...FULL_PERSON,
      ...kept('cat-health', 'cat-health-dentist'),
    ]);
    await editor.search('pets');
    editor.reload();
    await editor.ready();
    expect(editor.field()).toHaveValue('');
    expect(editor.pair()).toEqual(['Health', 'Dentist']);
    expect(await editor.stored()).toEqual([row('Kept', 'cat-health', 'cat-health-dentist')]);
  });

  it('without a business Book, Business Costs is not in the search or the list (R22)', async () => {
    const editor = await openEditor(NEW, FULL_PERSON);
    await editor.search('office');
    expect(editor.status()).toBe('1 category found');
    expect(editor.rows()).toEqual(['Stationery and postage, in Shopping']);
    const names = await editor.options('Category');
    expect(names).toContain('Shopping');
    expect(names).not.toContain('Business Costs');
  });

  it('with a business Book, Business Costs is in both and can be stored (R22)', async () => {
    const editor = await openEditor(NEW, [...FULL_PERSON, ...WITH_STUDIO]);
    await editor.user.type(editor.title(), 'Corner Cafe');
    expect(await editor.options('Category')).toContain('Business Costs');
    await editor.search('office');
    expect(editor.status()).toBe('3 categories found');
    await editor.tap('Office costs, in Business Costs');
    expect(editor.pair()).toEqual(['Business Costs', 'Office costs']);
    await editor.save();
    expect(await editor.stored()).toEqual([
      row('Corner Cafe', 'cat-business-costs', 'cat-business-costs-office-costs'),
    ]);
  });

  it('a stored Business Costs shows without a business Book and is kept (R22)', async () => {
    const editor = await openEditor(EDIT, [
      ...FULL_PERSON,
      ...kept('cat-business-costs', 'cat-business-costs-office-costs'),
    ]);
    expect(editor.pair()).toEqual(['Business Costs', 'Office costs']);
    await editor.user.type(editor.title(), ' Two');
    await editor.save();
    expect(await editor.stored()).toEqual([
      row('Kept Two', 'cat-business-costs', 'cat-business-costs-office-costs'),
    ]);
  });
});
