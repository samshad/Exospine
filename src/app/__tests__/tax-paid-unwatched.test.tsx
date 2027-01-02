/** What is paid is not read by the lists and editors of Entries, only by the Tax page (#706). */
import { listTaxPaid } from '@/db/repositories/tax-settlement-repository';
import { entrySeed, testEntry } from '@/db/testing';
import type { EntryId } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { startClock } from './helpers/schedule-app';
import { amount, ID, openPayment, payment } from './helpers/tax-payment-editor';

vi.mock('@/db/repositories/tax-settlement-repository', { spy: true });

let stop: (() => void) | undefined;
beforeEach(() => {
  startClock();
  vi.mocked(listTaxPaid).mockClear();
});
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.useRealTimers();
});

it.each([
  ['an ordinary Entry', 'plain'],
  ['a tax payment', ID],
])('does not read it for the delete of %s and its Undo', async (_, id) => {
  const plain = testEntry({ id: 'plain' as EntryId, title: 'Groceries' });
  const app = await openPayment(payment(), { more: entrySeed([plain]), path: `/entries/${id}` });
  stop = app.stop;
  const count = async () =>
    (await app.query<{ id: string }>('SELECT id FROM entries WHERE id = ?', [id])).length;
  await amount();
  await app.user.click(screen.getByRole('button', { name: 'Delete' }));
  await app.settle();
  expect(await count()).toBe(0);
  await app.user.click(await screen.findByRole('button', { name: 'Undo' }));
  await app.settle();
  await waitFor(async () => {
    expect(await count()).toBe(1);
  });
  expect(listTaxPaid).not.toHaveBeenCalled();
});
