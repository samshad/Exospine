/** "Search categories" in the filters of the Entries page (#988). */
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { moneyText } from '@/test/money-text';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  ENTRIES,
  listIs,
  openAt,
  openPanel,
  panelGone,
  TITLES,
  type FilterApp,
} from './helpers/category-filter';
import { FULL_PERSON, OLD_PERSON, onToday, used } from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const SEED = [...FULL_PERSON, ...ENTRIES];
const open = (path = '/entries', seed = SEED) => openAt(path, seed);

const totals = async (text: string) => {
  await waitFor(() => {
    expect(screen.getByRole('group', { name: 'Summary' })).toHaveTextContent(moneyText(text));
  });
};

const sorted = (app: FilterApp, name: string) => app.params(name).sort();

describe('The field in the Entries filters', () => {
  const own = (id: string, name: string, parentId: string | null) =>
    categorySeed([
      testCategory({ id: id as CategoryId, name, parentId: parentId as CategoryId | null }),
    ]);

  it('is not there with 12 main Categories, whatever the Subcategories (R19)', async () => {
    const app = open('/entries', [
      ...OLD_PERSON,
      ...own('cat-cheese', 'Cheese', 'cat-groceries'),
      ...used('cat-groceries', 1),
    ]);
    const panel = await openPanel(app);
    expect(panel.expense().length + panel.income().length).toBe(12);
    expect(panel.queryField()).toBeNull();
  });

  it('stands above the Categories with 13 (R19)', async () => {
    const app = open('/entries', [
      ...OLD_PERSON,
      ...own('cat-boat', 'Boat', null),
      ...used('cat-groceries', 1),
    ]);
    const panel = await openPanel(app);
    expect(panel.expense().length + panel.income().length).toBe(13);
    expect(panel.field().compareDocumentPosition(panel.box('Groceries'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});

describe('Searching in the Entries filters', () => {
  it('keeps the matching rows in their group and order, and counts them (R19)', async () => {
    const panel = await openPanel(open());
    const all = [panel.expense(), panel.income()];

    await panel.type('gift');
    expect(panel.expense()).toEqual(['Gifts and Giving']);
    expect(panel.income()).toEqual(['Family and Gifts']);
    expect(panel.status()).toBe('2 categories found');

    await panel.type('dentist');
    expect(panel.expense()).toEqual(['Health']);
    expect(panel.income()).toEqual([]);
    expect(panel.status()).toBe('1 category found');

    await panel.type('downtown');
    expect(panel.expense()).toEqual([]);
    expect(panel.status()).toBe('No categories found');

    await panel.type('');
    expect([panel.expense(), panel.income()]).toEqual(all);
    expect(all[0]?.length).toBeGreaterThan(12);
  });

  it('does not count a row that shows only because it is picked (R19)', async () => {
    const panel = await openPanel(open());
    await panel.toggle('Health');
    await panel.type('gift');
    expect(panel.expense()).toEqual(['Health', 'Gifts and Giving']);
    expect(panel.box('Health')).toBeChecked();
    expect(panel.status()).toBe('2 categories found');
    await panel.type('downtown');
    expect(panel.expense()).toEqual(['Health']);
    expect(panel.status()).toBe('No categories found');
  });

  it('applies two picks made through two searches, and nothing of the typed text (R19)', async () => {
    const app = open();
    const panel = await openPanel(app);
    await panel.type('dentist');
    await panel.toggle('Health');
    await panel.type('gift');
    await panel.toggle('Family and Gifts');
    expect(panel.box('Health')).toBeChecked();
    expect(panel.box('Family and Gifts')).toBeChecked();
    await panel.apply();

    await listIs(['Molar', 'Checkup', 'Clinic', 'Cheque']);
    await totals('Income $128.00 CAD · Expense $7.00 CAD');
    expect(sorted(app, 'category')).toEqual(['cat-family-and-gifts', 'cat-health']);
    expect([...new URLSearchParams(app.address()).keys()]).toEqual(['category', 'category']);
  });

  it('applies a Subcategory and "No subcategory" ticked among hidden rows (R19)', async () => {
    const app = open();
    const panel = await openPanel(app);
    await panel.toggle('Health');
    await panel.type('pets');
    await panel.toggle('Dentist');
    await panel.flip('No subcategory');
    await panel.type('gift');
    expect(panel.ticked().sort()).toEqual(['Dentist', 'Health', 'No subcategory']);
    await panel.apply();

    await listIs(['Molar', 'Clinic']);
    await totals('Expense $5.00 CAD');
    expect(app.params('category')).toEqual(['cat-health']);
    expect(app.params('sub')).toEqual(['cat-health-dentist']);

    app.reload();
    await listIs(['Molar', 'Clinic']);
    const again = await openPanel(app);
    expect(again.field()).toHaveValue('');
    expect(again.ticked().sort()).toEqual(['Dentist', 'Health', 'No subcategory']);
  });

  it('applies "Not these categories" while the search hides rows (R19)', async () => {
    const app = open();
    const panel = await openPanel(app);
    await panel.toggle('Health');
    await panel.toggle('Dentist');
    await panel.type('pets');
    await panel.flip('Not these categories');
    await panel.type('gift');
    expect(panel.ticked().sort()).toEqual(['Dentist', 'Health', 'Not these categories']);
    await panel.apply();

    // "Not these categories" matches only rows outside the chosen ones (m4.3a plan): all of Health goes.
    await listIs(['Kibble', 'Petrol', 'Milk', 'Present', 'Cheque']);
    await totals('Income $128.00 CAD · Expense $120.00 CAD');
    expect(app.params('category')).toEqual(['cat-health']);
  });

  it('applies nothing on Enter; Escape empties the field, then closes (R19)', async () => {
    const app = open();
    const panel = await openPanel(app);
    await panel.toggle('Health');
    await panel.type('gift');
    await app.user.keyboard('{Enter}');
    expect(panel.dialog).toBeInTheDocument();
    expect(panel.field()).toHaveValue('gift');
    expect(app.address()).toBe('');
    expect(screen.queryByText(/Categories:/)).toBeNull();

    await app.user.keyboard('{Escape}');
    expect(panel.field()).toHaveValue('');
    expect(panel.dialog).toBeInTheDocument();
    expect(panel.box('Health')).toBeChecked();
    await app.user.keyboard('{Escape}');
    await panelGone();
    await listIs(TITLES);
    expect(app.address()).toBe('');
  });

  it('is the same after Reload and after Back from an Entry (R19)', async () => {
    const app = open();
    const panel = await openPanel(app);
    await panel.type('dentist');
    await panel.toggle('Health');
    await panel.type('pets');
    await panel.toggle('Pets');
    await panel.apply();
    const both = ['Molar', 'Checkup', 'Clinic', 'Kibble'] as const;
    await listIs(both);

    app.reload();
    await listIs(both);
    await totals('Expense $15.00 CAD');

    await app.user.click(await screen.findByRole('button', { name: /Kibble/ }));
    await screen.findByRole('dialog', { name: 'Edit entry' });
    await app.back();
    await waitFor(() => {
      expect(app.path()).toBe('/entries');
    });
    await listIs(both);
    expect(sorted(app, 'category')).toEqual(['cat-health', 'cat-pets']);

    const again = await openPanel(app);
    expect(again.field()).toHaveValue('');
    expect(again.ticked().sort()).toEqual(['Health', 'Pets']);
  });
});
