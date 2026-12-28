import { act, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { sending } from './helpers/import-told';
import { openImport } from './helpers/import-twice';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  act(() => {
    toast.dismiss();
  });
  vi.useRealTimers();
});

const HEADER = 'Date,Description,Amount';
const RENT = '2026-12-01,Rent,-900.00';
const FUEL = '2026-12-02,Fuel,-60.00';
const BAD = '2026-12-03,Broken,abc';

const FILES = [
  {
    story: '1 good row',
    lines: [HEADER, RENT],
    rows: /\(1 row\)/,
    added: 1,
    skipped: 0,
    said: 'Saved 1 entry (0 skipped).',
  },
  {
    story: '1 good and 1 bad',
    lines: [HEADER, RENT, BAD],
    rows: /\(2 rows\)/,
    added: 1,
    skipped: 1,
    said: 'Saved 1 entry (1 skipped).',
  },
  {
    story: '2 good rows',
    lines: [HEADER, RENT, FUEL],
    rows: /\(2 rows\)/,
    added: 2,
    skipped: 0,
    said: 'Saved 2 entries (0 skipped).',
  },
];

it.each(FILES)(
  '$story: counts the rows and the saved entries (#700)',
  async ({ lines, rows, added, skipped, said }) => {
    const app = await openImport();
    await app.user.upload(
      await screen.findByLabelText('Choose CSV file'),
      new File([lines.join('\n')], 'bank.csv', { type: 'text/csv' }),
    );
    await screen.findByRole('heading', { name: 'Map Bank Columns' });
    expect(screen.getByText(rows)).toBeVisible();
    await app.user.click(screen.getByRole('button', { name: 'Continue to Import Check' }));
    await screen.findByRole('heading', { name: 'Import Check' });
    await app.confirm();
    await app.done(added, skipped);
    expect(screen.getByText(said)).toBeVisible();
  },
  30_000,
);

it.each(FILES)(
  '$story: the toast of a page that is off the screen counts the same (#700)',
  async ({ lines, said }) => {
    const app = await openImport();
    const land = await sending(app, lines);
    await app.go('/settings');
    await land();
    await waitFor(() => {
      expect(screen.getByText(said)).toBeInTheDocument();
    });
  },
  30_000,
);
