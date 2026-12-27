import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { startClock } from './helpers/schedule-app';
import { taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

describe('a bank file into a Business Account, inside a filed quarter', () => {
  it('asks the filed-return question and stores nothing yet', async () => {
    const app = openFiled('/settings/data-backup/import', taxSeed(taxFiling('q3')));
    await screen.findByRole('heading', { name: 'Import CSV' });
    const csv = 'Date,Description,Amount,Account\n2026-08-10,a,113.00,Business Chequing';
    await app.user.upload(
      screen.getByLabelText('Choose CSV file'),
      new File([csv], 'bank.csv', { type: 'text/csv' }),
    );
    await app.user.click(await screen.findByRole('radio', { name: 'Money in' }));
    await app.user.click(screen.getByRole('button', { name: 'Continue to Import Check' }));
    const confirm = await screen.findByRole('button', { name: 'Confirm Import' });
    await waitFor(() => {
      expect(confirm).toBeEnabled();
    });
    await app.user.click(confirm);
    expect(
      await screen.findByRole('dialog', { name: 'Change a filed return?' }),
    ).toBeInTheDocument();
    expect(await app.rows('SELECT book_id FROM entries')).toEqual([]);
  });
});
