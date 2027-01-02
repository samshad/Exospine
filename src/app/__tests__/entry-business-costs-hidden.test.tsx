/** Business Costs in the Entry form without a business Book (R22, #987). Today is 2 January 2027. */
import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  ADVERTISING,
  archiveStudio,
  BUSINESS,
  inMore,
  ofBusiness,
  searched,
  USUAL,
  WITH_SHOP,
  WITHOUT_BUSINESS,
} from './helpers/business-costs';
import {
  choice,
  entryForm,
  FULL_PERSON,
  onToday,
  openApp,
  used,
  WITH_STUDIO,
} from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

/** Business Costs is by far the most used Category. */
const MOST_USED = used(BUSINESS, 5);

/** No business Book, and one stored Expense under Business Costs, "Advertising". */
const STORED: readonly Statement[] = [
  ...FULL_PERSON,
  ...entrySeed([
    testEntry({
      id: 'e1' as EntryId,
      title: 'Flyers',
      categoryId: BUSINESS as CategoryId,
      subcategoryId: ADVERTISING as CategoryId,
    }),
  ]),
];

async function newChoice(seed: readonly Statement[]) {
  const app = openApp('/entries/new', seed);
  const form = await entryForm();
  return { app, form, category: choice(form) };
}

describe('without a business Book', () => {
  it('has Business Costs in no first choice, not in "More" and not in the search (R22)', async () => {
    const { app, form, category } = await newChoice([...FULL_PERSON, ...MOST_USED]);
    expect(category.shown()).toEqual(USUAL);
    expect(await inMore(app.user, form)).toEqual(WITHOUT_BUSINESS);
    expect(ofBusiness(await searched(app.user, category, 'business costs'))).toEqual([]);
    expect(ofBusiness(await searched(app.user, category, 'advertising'))).toEqual([]);
    expect(await searched(app.user, category, 'dentist')).toContain('Dentist, in Health');
  });

  it('shows a stored Business Costs and its Subcategory, and keeps both when the title is changed (R22)', async () => {
    const app = openApp('/entries/e1', STORED);
    const form = await entryForm('Edit entry');
    expect(choice(form).chosen()).toEqual(['Business Costs']);
    expect(choice(form).chosenSubcategory()).toEqual(['Advertising']);
    await app.user.type(within(form).getByDisplayValue('Flyers'), ' May');
    await app.user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
    });
    expect(await app.query('SELECT title, category_id, subcategory_id FROM entries')).toEqual([
      { title: 'Flyers May', category_id: BUSINESS, subcategory_id: ADVERTISING },
    ]);
    app.reload('/entries/e1');
    const again = choice(await entryForm('Edit entry'));
    expect(again.chosen()).toEqual(['Business Costs']);
    expect(again.chosenSubcategory()).toEqual(['Advertising']);
  });

  it('counts an archived business Book as none (R22)', async () => {
    const { app, form, category } = await newChoice([
      ...FULL_PERSON,
      ...WITH_STUDIO,
      archiveStudio,
      ...MOST_USED,
    ]);
    expect(category.shown()).toEqual(USUAL);
    expect(await inMore(app.user, form)).toEqual(WITHOUT_BUSINESS);
    expect(ofBusiness(await searched(app.user, category, 'business costs'))).toEqual([]);
    expect(await searched(app.user, category, 'dentist')).toContain('Dentist, in Health');
  });

  it('shows Business Costs with an active business Book beside an archived one (R22)', async () => {
    const { app, form, category } = await newChoice([
      ...FULL_PERSON,
      ...WITH_STUDIO,
      archiveStudio,
      ...WITH_SHOP,
      ...MOST_USED,
    ]);
    // The most used one and the first 7 of the list, in the order of the list (R13).
    expect(category.shown()).toEqual([...USUAL.slice(0, 7), 'Business Costs']);
    expect(await inMore(app.user, form)).toContain('Business Costs');
    expect(await searched(app.user, category, 'advertising')).toContain(
      'Advertising, in Business Costs',
    );
  });
});
