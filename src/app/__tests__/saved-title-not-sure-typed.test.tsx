/** "Not sure" typed in the Saved Title editor: never a match, never counted (#967, R8, R12). */
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { describe, expect, it, vi } from 'vitest';

import { FULL_PERSON, OLD_PERSON, onToday } from './helpers/category-picker';
import { NEW, openEditor } from './helpers/saved-title-search';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const OWN = categorySeed([testCategory({ id: 'own-not-sure' as CategoryId, name: 'Not sure' })]);

describe('"Not sure" typed in the Saved Title editor', () => {
  it.each([
    ['Health', 'not sure', 'Other Expense'],
    ['Health', 'not su', 'Other Expense'],
    ['Salary', 'not sure', 'Other Income'],
    ['Salary', 'not su', 'Other Income'],
  ])(
    'with %s chosen, "%s" shows its row once, not counted, and picks %s (R8, R12)',
    async (chosen, text, main) => {
      const editor = await openEditor(NEW, FULL_PERSON);
      await editor.choose('Category', chosen);
      await editor.search(text);

      expect(editor.rows()).toEqual(['Not sure']);
      expect(editor.status()).toBe('No categories found');

      await editor.tap('Not sure');
      expect(editor.pair()).toEqual([main, 'Not sure']);
    },
  );

  it.each(['not sure', 'not su'])(
    'with no Category chosen, "%s" shows no row, and other searches go on (R8, R12)',
    async (text) => {
      const editor = await openEditor(NEW, FULL_PERSON);
      await editor.search(text);

      expect(editor.rows()).toEqual([]);
      expect(editor.status()).toBe('No categories found');

      await editor.search('insurance');
      expect(editor.rows().at(-1)).toBe('Show all 13 matches');
    },
  );

  it('with "Health" chosen puts the row after the match and counts the match only (R8, R12)', async () => {
    const editor = await openEditor(NEW, FULL_PERSON);
    await editor.choose('Category', 'Health');
    await editor.search('dentist');

    expect(editor.rows()).toEqual(['Dentist, in Health', 'Not sure']);
    expect(editor.status()).toBe('1 category found');
  });

  it('with no Category chosen shows the match alone (R12)', async () => {
    const editor = await openEditor(NEW, FULL_PERSON);
    await editor.search('dentist');

    expect(editor.rows()).toEqual(['Dentist, in Health']);
    expect(editor.status()).toBe('1 category found');
  });

  it('finds a Category the person named "Not sure" by its name (R2)', async () => {
    const editor = await openEditor(NEW, [...OLD_PERSON, ...OWN]);
    await editor.search('not sure');

    expect(editor.rows()).toEqual(['Not sure']);
    expect(editor.status()).toBe('1 category found');
  });
});
