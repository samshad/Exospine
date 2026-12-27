/** The hard cases of the Tax part of the Loan form (#710): what hides it, typing, currencies. */
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId, CurrencyCode } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BOOKS_SEED,
  EXCEEDS,
  HELP,
  openLoanTax,
  SEED,
  storedTax,
  till,
} from './helpers/loan-tax-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const open = (tax = 500, currency = 'USD') =>
  openLoanTax([...SEED, ...till(currency), storedTax(tax)]);
type App = Awaited<ReturnType<typeof open>>;

const CHOICES: readonly [string, (app: App) => Promise<void>, (app: App) => Promise<void>][] = [
  [
    'Lent',
    (app) => app.press('Lent', 'radio'),
    async (app) => {
      await app.press('Borrowed', 'radio');
    },
  ],
  [
    'Into one of my accounts',
    (app) => app.press('Into one of my accounts', 'radio'),
    (app) => app.press(/^Straight to a purchase/, 'radio'),
  ],
  ['a Home Book', (app) => app.pickBook(/Personal|Home/), (app) => app.pickBook(/Shop/)],
];

describe('the Tax part and the choices that take no tax', () => {
  it.each(CHOICES)('goes and comes back with what was typed (%s)', async (_, away, back) => {
    const app = await open();
    await app.type('Tax Amount', '12');
    await away(app);
    expect(app.editor().queryByText(HELP)).toBeNull();
    await back(app);
    expect(app.taxField('Tax Amount').value).toBe('12');
  });

  it.each(CHOICES)('leaves no tax on the start row after Save (%s)', async (name, away) => {
    const app = await open();
    await away(app);
    if (name === 'Lent') await app.press('Gifts back');
    if (name === 'Into one of my accounts') {
      await app.user.click(app.editor().getByRole('combobox', { name: /Account/ }));
      await app.user.click(await screen.findByRole('option', { name: /Main/ }));
    }
    await app.save();
    expect(screen.queryByRole('dialog', { name: 'Edit loan' })).toBeNull();
    expect(await app.start()).toMatchObject({ tax_amount: null });
  });
});

describe('the Tax part while the person types', () => {
  it('stays with an empty name and an empty or half typed amount', async () => {
    const app = await openLoanTax(SEED, '/plan/loans/new', 'New loan');
    await app.press('Borrowed', 'radio');
    await app.press(/^Straight to a purchase/, 'radio');
    await app.pickBook(/Shop/);
    expect(app.editor().getByText(HELP)).toBeTruthy();
    await app.press(/^HST/);
    await app.type('Loan amount', '12+');
    expect(app.editor().getByText(HELP)).toBeTruthy();
    await app.type('Loan amount', '');
    expect(app.editor().getByText(HELP)).toBeTruthy();
    expect(app.editor().getByRole('button', { name: /^HST/ }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('keeps a typed tax while the amount of a saved Loan is emptied', async () => {
    const app = await open();
    await app.type('Tax Amount', '12');
    await app.type('Loan amount', '');
    expect(app.taxField('Tax Amount').value).toBe('12');
    await app.type('Loan amount', '1150');
    expect(app.taxField('Tax Amount').value).toBe('12');
  });
});

describe('Tax switched off', () => {
  it('shows no Tax part and keeps the stored tax through a rename', async () => {
    const app = await openLoanTax([...BOOKS_SEED, ...till(), storedTax(500)]);
    expect(app.editor().queryByText(HELP)).toBeNull();
    await app.type('Loan name', 'Register');
    await app.save();
    expect(await app.start()).toMatchObject({ tax_amount: 500 });
  });
});

describe('the Tax part and the currency', () => {
  it.each([
    ['JPY', '1150', 150, 1150],
    ['KWD', '115', 15000, 115000],
  ])('saves a new Loan in %s with its own decimals', async (currency, typed, tax, amount) => {
    const account = accountStatement(
      testAccount({ id: 'acc-2' as AccountId, name: 'Abroad', currency: currency as CurrencyCode }),
    );
    const app = await openLoanTax([...SEED, account], '/plan/loans/new', 'New loan');
    await app.type('Loan name', 'Till');
    await app.type('Loan amount', typed);
    await app.press('Borrowed', 'radio');
    await app.press(/^Straight to a purchase/, 'radio');
    await app.press(new RegExp(currency), 'radio');
    await app.type('Loan amount', typed);
    await app.pickBook(/Shop/);
    await app.press('Shopping');
    await app.press(/^HST/);
    await app.save();
    expect(await app.start()).toMatchObject({ currency, amount, tax_amount: tax });
  });

  it('edits a Loan in another currency than the main one', async () => {
    const app = await open(500, 'EUR');
    await app.type('Tax Amount', '12.34');
    await app.save();
    expect(await app.start()).toMatchObject({ currency: 'EUR', tax_amount: 1234 });
  });
});

describe('the tax and the Principal changed in one save', () => {
  it.each([
    ['up', '2000', '200', 200000, 20000],
    ['down', '600', '50', 60000, 5000],
  ])('stores both, %s', async (_, principal, typed, amount, tax) => {
    const app = await open(500);
    await app.type('Loan amount', principal);
    await app.type('Tax Amount', typed);
    await app.save();
    expect(await app.start()).toMatchObject({ amount, tax_amount: tax });
  });

  it('works a rate picked here out from the new Principal', async () => {
    const app = await open(500);
    await app.press(/^HST/);
    await app.type('Loan amount', '2300');
    await app.save();
    expect(await app.start()).toMatchObject({ amount: 230000, tax_amount: 30000 });
  });

  it('stops a typed tax above a lowered Principal', async () => {
    const app = await open(500);
    await app.type('Tax Amount', '700');
    await app.type('Loan amount', '600');
    await app.save();
    expect(app.editor().getByText(EXCEEDS)).toBeTruthy();
    expect(app.taxField('Tax Amount').getAttribute('aria-invalid')).toBe('true');
    const described = app.taxField('Tax Amount').getAttribute('aria-describedby') ?? '';
    const texts = described.split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(texts).toContain(EXCEEDS);
    expect(await app.start()).toMatchObject({ amount: 115000, tax_amount: 500 });
  });
});

describe('the keyboard', () => {
  it('reaches the chips and the typed tax in the order they stand', async () => {
    const app = await open(500);
    const chips = [
      app.editor().getByRole('button', { name: /^HST/ }),
      app.editor().getByRole('button', { name: 'No tax' }),
    ];
    const field = app.taxField('Tax Amount');
    const reached: Element[] = [];
    app.editor().getByLabelText<HTMLInputElement>('Loan name').focus();
    for (let i = 0; i < 60 && document.activeElement !== field; i += 1) {
      await app.user.tab();
      if (document.activeElement !== null) reached.push(document.activeElement);
    }
    expect(document.activeElement).toBe(field);
    const places = chips.map((chip) => reached.indexOf(chip));
    expect(places.every((place) => place >= 0)).toBe(true);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });
});
