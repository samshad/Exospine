import { entrySeed, loanRow, loanStatement, testLoan } from '@/db/testing';
import type { CategoryId, CivilDate, LoanId, MinorUnits, TaxRate } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { startClock } from './helpers/schedule-app';
import { SHOP, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const LOAN = 'oven' as LoanId;

/** A store-financed Loan of 1,000.00 whose start row, inside the filed Q3 2026, carries tax. */
function open(started = '2026-08-10') {
  const loan = testLoan({
    id: LOAN,
    name: 'Oven',
    direction: 'borrowed',
    bookId: SHOP.id,
    countedCategoryId: 'cat-groceries' as CategoryId,
  });
  const start = loanRow('start', LOAN, 'loan-principal', 100000, {
    accountId: null,
    bookId: SHOP.id,
    direction: 'inflow',
    occurredOn: started as CivilDate,
    taxLabel: 'HST',
    taxRate: '13' as unknown as TaxRate,
    taxAmount: 11504 as MinorUnits,
  });
  const seed = taxSeed(taxFiling('q3'), loanStatement(loan), ...entrySeed([start]));
  const app = openFiled('/entries/start', seed);
  const stored = async () =>
    (await app.rows<{ id: string }>('SELECT id FROM entries')).map((row) => row.id);
  return { ...app, stored };
}

async function editor() {
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  return { dialog, remove: within(dialog).getByRole('button', { name: 'Delete' }) };
}

const asking = { name: 'Change a filed return?' };
const question = () => screen.findByRole('dialog', asking);

describe('Delete of a financed start in the editor (#710)', () => {
  it('asks first; "Go back" keeps it and "Delete anyway" deletes it', async () => {
    const { user, stored } = open();
    const { dialog, remove } = await editor();
    await user.click(remove);
    await user.click(within(await question()).getByRole('button', { name: 'Go back' }));
    expect(dialog).toBeInTheDocument();
    expect(await stored()).toEqual(['start']);
    await user.click(remove);
    await user.click(within(await question()).getByRole('button', { name: 'Delete anyway' }));
    await waitFor(async () => {
      expect(await stored()).toEqual([]);
    });
    expect(await screen.findByText('Entry deleted')).toBeInTheDocument();
  });

  it('asks nothing for one outside every filed period', async () => {
    const { user, stored } = open('2026-11-05');
    const { remove } = await editor();
    await user.click(remove);
    await waitFor(async () => {
      expect(await stored()).toEqual([]);
    });
    expect(screen.queryByRole('dialog', asking)).not.toBeInTheDocument();
  });

  it('offers no Delete while the financed starts cannot be read', async () => {
    const view = open();
    view.fail('entries e WHERE (e.kind');
    expect(await screen.findByText('Could not open the entry. Try again.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });
});
