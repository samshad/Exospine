import { createMemoryClient, createMemoryStorage } from '@/db/testing';
import type { MemoryClient } from '@/db/testing';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

/** Imports a file with these amounts through the screens, and gives the saved rows. */
async function importAmounts(amounts: readonly string[], answer: string | null) {
  let client: MemoryClient | undefined;
  const user = userEvent.setup();
  renderApp({
    path: '/settings/data-backup/import',
    start: memoryStart(ONBOARDED, createMemoryStorage(), async () => {
      client = await createMemoryClient();
      return client;
    }),
  });
  const lines = ['Date,Description,Amount', ...amounts.map((a) => `2026-12-01,Row,${a}`)];
  await screen.findByRole('heading', { name: 'Import CSV' });
  await user.upload(
    screen.getByLabelText('Choose CSV file'),
    new File([lines.join('\n')], 'bank.csv', { type: 'text/csv' }),
  );
  const next = await screen.findByRole('button', { name: 'Continue to Import Check' });
  if (answer === null) {
    expect(screen.queryByText('Amounts without a minus sign are')).not.toBeInTheDocument();
  } else {
    expect(screen.getByRole('radio', { name: 'Money in' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Money out' })).not.toBeChecked();
    await user.click(screen.getByRole('radio', { name: answer }));
  }
  await user.click(next);
  await user.click(await screen.findByRole('button', { name: 'Confirm Import' }));
  await screen.findByRole('heading', { name: 'Import Complete' });
  if (client === undefined) throw new Error('no database');
  return client.query('SELECT amount, direction FROM entries ORDER BY amount');
}

describe('amounts that say CR or DR, as saved (#693)', () => {
  it.each([
    ['Money in', 'inflow'],
    ['Money out', 'outflow'],
  ])('"%s" never turns them', async (answer, unmarked) => {
    expect(await importAmounts(['20.00 CR', '30.00 DR', '45.00'], answer)).toEqual([
      { amount: 2000, direction: 'inflow' },
      { amount: 3000, direction: 'outflow' },
      { amount: 4500, direction: unmarked },
    ]);
  });

  it('need no answer when all of them do', async () => {
    expect(await importAmounts(['20.00 CR', '30.00 DR'], null)).toEqual([
      { amount: 2000, direction: 'inflow' },
      { amount: 3000, direction: 'outflow' },
    ]);
  });
});
