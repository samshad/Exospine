import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { EXCEEDS, HELP, openLoanTax, SEED, storedTax, till } from './helpers/loan-tax-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

describe('the Tax part of the Loan form (#710)', () => {
  it('starts on No tax, and a rate is saved on the start row', async () => {
    const app = await openLoanTax([...SEED, ...till()]);
    expect(app.editor().getByText(HELP)).toBeTruthy();
    expect(app.editor().getByRole('button', { name: 'No tax' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await app.press(/^HST/);
    await app.press(/^Save$/);
    expect(await app.start()).toMatchObject({ tax_label: 'HST', tax_amount: 15000 });
  });

  it.each([
    ['JPY', '230000', 30000],
    ['KWD', '230', 30000],
  ])('shows the figure it saves when the amount changes (%s)', async (currency, typed, tax) => {
    const app = await openLoanTax([...SEED, ...till(currency)]);
    await app.press(/^HST/);
    await app.press(/^Save$/);
    await app.go('/plan/loans/loan-1/edit');
    await app.settle();
    await app.type(/Loan amount/, typed);
    const shown = app.editor().getByText(/^HST Amount/).textContent;
    await app.press(/^Save$/);
    expect(await app.start()).toMatchObject({ tax_amount: tax });
    expect(shown).toContain('30');
  });

  it('goes away when the choice takes no tax and brings the typed tax back', async () => {
    const app = await openLoanTax([...SEED, ...till()]);
    await app.press(/^HST/);
    await app.press('Edit HST');
    await app.type('HST Amount', '12');
    await app.press('Into one of my accounts', 'radio');
    expect(app.editor().queryByText(HELP)).toBeNull();
    await app.press(/^Straight to a purchase/, 'radio');
    expect(app.editor().getByLabelText<HTMLInputElement>('HST Amount').value).toBe('12');
    await app.press(/^Save$/);
    expect(await app.start()).toMatchObject({ tax_amount: 1200 });
  });

  it('clears a stored tax when the choice takes none', async () => {
    const app = await openLoanTax([...SEED, ...till(), storedTax(500)]);
    await app.user.click(app.editor().getByRole('combobox', { name: /Book/ }));
    await app.user.click(await screen.findByRole('option', { name: /Personal|Home/ }));
    expect(app.editor().queryByText(HELP)).toBeNull();
    await app.press(/^Save$/);
    expect(await app.start()).toMatchObject({ tax_amount: null });
  });

  it('stops a tax above the amount before anything is written', async () => {
    const app = await openLoanTax([...SEED, ...till()]);
    await app.press(/^HST/);
    await app.press('Edit HST');
    await app.type('HST Amount', '2000');
    await app.press(/^Save$/);
    expect(app.editor().getByText(EXCEEDS)).toBeTruthy();
    expect(await app.start()).toMatchObject({ tax_amount: null });
  });

  const ABOVE = 'UPDATE entries SET tax_amount = 200000, tax_is_manual = 1';

  it('says what is wrong with an older tax above its amount, and a rename still saves', async () => {
    const app = await openLoanTax([...SEED, ...till(), { sql: ABOVE, params: [] }]);
    expect(app.editor().getByText(EXCEEDS)).toBeTruthy();
    await app.type('Loan name', 'Register');
    await app.press(/^Save$/);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.start()).toMatchObject({ tax_amount: 200000 });
  });

  it('lets the older tax be put right', async () => {
    const app = await openLoanTax([...SEED, ...till(), { sql: ABOVE, params: [] }]);
    await app.type('Tax Amount', '100');
    await app.press(/^Save$/);
    expect(await app.start()).toMatchObject({ tax_amount: 10000 });
  });

  it('saves the tax of a new Loan, stopping one above the amount first', async () => {
    const app = await openKeptApp('/plan/loans/new', SEED);
    const editor = () => within(screen.getByRole('dialog', { name: 'New loan' }));
    await screen.findByRole('dialog', { name: 'New loan' });
    await app.settle();
    await app.user.type(editor().getByLabelText('Loan name'), 'Till');
    await app.user.type(editor().getByLabelText('Loan amount'), '100');
    await app.user.click(editor().getByRole('radio', { name: 'Borrowed' }));
    await app.user.click(editor().getByRole('radio', { name: /^Straight to a purchase/ }));
    await app.user.click(editor().getByRole('combobox', { name: /Book/ }));
    await app.user.click(await screen.findByRole('option', { name: /Shop/ }));
    await app.user.click(editor().getByRole('button', { name: 'Shopping' }));
    await app.user.click(editor().getByRole('button', { name: /^HST/ }));
    await app.user.click(editor().getByRole('button', { name: 'Edit HST' }));
    const field = editor().getByLabelText('HST Amount');
    await app.user.clear(field);
    await app.user.type(field, '200');
    await app.user.click(editor().getByRole('button', { name: /^Save$/ }));
    await app.settle();
    expect(editor().getByText(EXCEEDS)).toBeTruthy();
    expect(await app.query('SELECT id FROM loans')).toEqual([]);
    await app.user.clear(field);
    await app.user.type(field, '13');
    await app.user.click(editor().getByRole('button', { name: /^Save$/ }));
    await app.settle();
    expect(await app.query('SELECT amount, tax_amount FROM entries')).toEqual([
      { amount: 10000, tax_amount: 1300 },
    ]);
  });
});
