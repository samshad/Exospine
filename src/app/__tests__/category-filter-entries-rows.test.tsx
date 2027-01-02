/** Rows that stay or hide in the Categories of the Entries filters (#988). */
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ENTRIES, listIs, openAt, openPanel, TITLES } from './helpers/category-filter';
import { FULL_PERSON, onToday, used, WITH_STUDIO } from './helpers/category-picker';
import { pressWhenReadsFail } from './helpers/press-when-reads-fail';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const open = (path = '/entries', seed = [...FULL_PERSON, ...ENTRIES]) => openAt(path, seed);

describe('A row unticked during a search (Entries)', () => {
  async function pickTwo() {
    const app = open();
    const panel = await openPanel(app);
    await panel.toggle('Car');
    await panel.toggle('Pets');
    await panel.type('dentist');
    expect(panel.expense()).toEqual(['Health', 'Car', 'Pets']);
    return { app, panel };
  }

  it('stays, unticked and with the focus, until the text changes (R19)', async () => {
    const { app, panel } = await pickTwo();
    await panel.toggle('Pets');
    expect(panel.expense()).toEqual(['Health', 'Car', 'Pets']);
    expect(panel.box('Pets')).not.toBeChecked();
    expect(panel.box('Pets')).toHaveFocus();
    expect(panel.status()).toBe('1 category found');

    await panel.type('gift');
    expect(panel.queryBox('Pets')).toBeNull();
    expect(panel.box('Car')).toBeChecked();
    await panel.apply();
    await listIs(['Petrol']);
    expect(app.params('category')).toEqual(['cat-car']);
  });

  it('is not applied while its row still shows (R19)', async () => {
    const { app, panel } = await pickTwo();
    await panel.toggle('Pets');
    expect(panel.box('Pets')).not.toBeChecked();
    await panel.apply();
    await listIs(['Petrol']);
    expect(app.params('category')).toEqual(['cat-car']);
  });

  it('stays after Reset, which keeps the typed text (R19)', async () => {
    const { app, panel } = await pickTwo();
    await panel.press('Reset');
    expect(panel.field()).toHaveValue('dentist');
    expect(panel.expense()).toEqual(['Health', 'Car', 'Pets']);
    expect(panel.ticked()).toEqual([]);

    await panel.type('gift');
    expect(panel.expense()).toEqual(['Gifts and Giving']);
    await panel.apply();
    await listIs(TITLES);
    expect(app.params('category')).toEqual([]);
  });
});

describe('Business Costs in the Entries filters', () => {
  const car = [...FULL_PERSON, ...used('cat-car', 1)];
  const boxes = async (path: string, seed: typeof car) => {
    const panel = await openPanel(open(path, seed));
    expect(panel.box('Car')).toBeInTheDocument();
    return panel;
  };

  it('has no check box without a business Book, searched for or not (R22)', async () => {
    const panel = await boxes('/entries', car);
    expect(panel.queryBox('Business Costs')).toBeNull();
    await panel.type('fuel');
    expect(panel.expense()).toEqual(['Car']);
    expect(panel.status()).toBe('1 category found');
  });

  it.each([
    ['an Entry ever used it', '/entries', [...car, ...used('cat-business-costs', 1, '2020-05-01')]],
    ['the address picks it', '/entries?category=cat-business-costs', car],
    ['there is a business Book', '/entries', [...car, ...WITH_STUDIO]],
  ])('has one when %s (R22)', async (_, path, seed) => {
    const panel = await boxes(path, seed);
    expect(panel.box('Business Costs')).toBeInTheDocument();
    await panel.type('fuel');
    expect(panel.expense()).toEqual(['Car', 'Business Costs']);
  });

  it('opens the panel, with Business Costs, when the use cannot be counted (R22)', async () => {
    await pressWhenReadsFail('/entries', [...FULL_PERSON, ...ENTRIES], () =>
      screen.findByRole('button', { name: /^(More filters|Filters)$/ }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Filters' }, { timeout: 10_000 });
    expect(within(dialog).getByRole('checkbox', { name: 'Car' })).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Business Costs' })).toBeInTheDocument();
  }, 20_000);
});
