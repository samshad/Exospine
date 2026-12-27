/** Pay all due beside one row whose next occurrence would be on a deleted Account. */
import { entrySeed } from '@/db/testing';
import type { AccountId } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { sub } from './helpers/auto-pay-rows';
import { openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

it('pays the three others and says that one was not paid', async () => {
  const chq = 'chq' as AccountId;
  // An older fault: the Account is gone. Auto-pay is off, so the rows wait for the button.
  const app = openSchedule('/entries/scheduled', [
    ...entrySeed([
      sub('bad', '2026-12-12', { scheduleKind: 'repeating', accountId: chq }),
      ...['g1', 'g2', 'g3'].map((id) => sub(id, '2026-12-12', { scheduleKind: 'repeating' })),
    ]),
  ]);
  const button = await screen.findByRole('button', { name: 'Pay all due' });
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  // Its Delete Marker comes in a write of its own: one that makes the fault is refused.
  await app.write(`INSERT INTO delete_markers
    (id, table_name, row_id, deleted_at, created_at, updated_at)
    VALUES ('gone', 'accounts', 'chq', 1, 1, 1)`);
  await app.user.click(button);
  expect(await screen.findByText('Paid 3 entries. 1 could not be paid.')).toBeVisible();
  const paid = (await app.rows()).filter((row) => row.status === 'posted').map((row) => row.id);
  expect(paid.sort()).toEqual(['g1', 'g2', 'g3']);

  // The one left out can still be found, and a second press pays nothing.
  expect(await screen.findByRole('button', { name: /^bad/ })).toBeVisible();
  const before = await app.rows();
  await app.user.click(screen.getByRole('button', { name: 'Pay all due' }));
  expect(await screen.findByText('Paid 0 entries. 1 could not be paid.')).toBeVisible();
  expect(await app.rows()).toEqual(before);
});
