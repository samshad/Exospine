import { createMemoryClient, createMemoryStorage } from '@/db/testing';
import type { MemoryClient } from '@/db/testing';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const BANK_FILE = [
  'Date,Description,Direction,Amount',
  '2026-12-01,Grocer,DEBIT,5.00',
  '2026-12-02,Refund,CREDIT,7.00',
  '2026-12-03,Kiosk,,6.00',
].join('\n');

const REASON = 'Row 4: The direction is blank and the amount has no minus sign';

/** The bank file is picked and the person is on Import Check. */
async function openCheck() {
  let client: MemoryClient | undefined;
  const user = userEvent.setup();
  renderApp({
    path: '/settings/data-backup/import',
    start: memoryStart(ONBOARDED, createMemoryStorage(), async () => {
      client = await createMemoryClient();
      return client;
    }),
  });
  await screen.findByRole('heading', { name: 'Import CSV' });
  await user.upload(
    screen.getByLabelText('Choose CSV file'),
    new File([BANK_FILE], 'bank.csv', { type: 'text/csv' }),
  );
  await user.click(await screen.findByRole('button', { name: 'Continue to Import Check' }));
  await screen.findByRole('heading', { name: 'Import Check' });
  const query = (sql: string) => {
    if (client === undefined) throw new Error('no database');
    return client.query(sql);
  };
  return { user, query };
}

const count = (id: 'rows-skipped' | 'entries-to-save') => screen.getByTestId(`count-${id}`);

describe('a bank row with a blank Direction cell (#693)', () => {
  it('is counted and listed as skipped, and is not saved', async () => {
    const { user, query } = await openCheck();
    expect(count('rows-skipped')).toHaveTextContent(/^1$/);
    expect(count('entries-to-save')).toHaveTextContent(/^2$/);
    await user.click(screen.getByRole('button', { name: 'Show skipped rows (1)' }));
    expect(screen.getByText(REASON)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm Import' }));
    await screen.findByRole('heading', { name: 'Import Complete' });
    expect(await query('SELECT amount, direction FROM entries ORDER BY amount')).toEqual([
      { amount: 500, direction: 'outflow' },
      { amount: 700, direction: 'inflow' },
    ]);
  }, 30_000);

  it('is read after Direction is set to None and the question is answered', async () => {
    const { user } = await openCheck();
    await user.click(screen.getByRole('button', { name: 'Back to column mapping' }));
    await screen.findByRole('heading', { name: 'Map Bank Columns' });
    await user.click(screen.getByRole('combobox', { name: /^Direction/ }));
    await user.click(await screen.findByRole('option', { name: /None/ }));
    await user.click(screen.getByRole('radio', { name: 'Money out' }));
    await user.click(screen.getByRole('button', { name: 'Continue to Import Check' }));
    await screen.findByRole('heading', { name: 'Import Check' });

    expect(count('rows-skipped')).toHaveTextContent(/^0$/);
    expect(count('entries-to-save')).toHaveTextContent(/^3$/);
  }, 30_000);
});
