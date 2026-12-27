import { createMemoryClient, createMemoryStorage } from '@/db/testing';
import type { MemoryClient } from '@/db/testing';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const LONG = 'ELECTRICITY-AND-WATER-STANDING-ORDER-0000123';
const FILE = [`12/25/2026,${LONG},45.00`, '12/26/2026,Fuel,60.00'].join('\n');

describe('a bank file with no header row (#693)', () => {
  it('is mapped by hand by the made-up column names, and no row is lost', async () => {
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
      new File([FILE], 'bank.csv', { type: 'text/csv' }),
    );
    const next = await screen.findByRole('button', { name: 'Continue to Import Check' });
    expect(next).toBeDisabled();

    const choose = async (picker: string, column: string) => {
      await user.click(screen.getByRole('combobox', { name: picker }));
      await user.click(await screen.findByRole('option', { name: column }));
    };
    await choose('Date', 'Column 1 (12/25/2026)');
    await choose('Amount', 'Column 3 (45.00)');
    await choose('Title', `Column 2 (${LONG.slice(0, 30)})`);

    await user.click(screen.getByRole('radio', { name: 'Money out' }));
    await user.click(next);
    await user.click(await screen.findByRole('button', { name: 'Confirm Import' }));
    await screen.findByRole('heading', { name: 'Import Complete' });

    if (client === undefined) throw new Error('no database');
    expect(
      await client.query(
        'SELECT occurred_on, amount, direction, title FROM entries ORDER BY occurred_on',
      ),
    ).toEqual([
      { occurred_on: '2026-12-25', amount: 4500, direction: 'outflow', title: LONG },
      { occurred_on: '2026-12-26', amount: 6000, direction: 'outflow', title: 'Fuel' },
    ]);
  });
});
