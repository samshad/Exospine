/** #702: an open question on an Account that is merged or closed, and over midnight. */
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { counted, fakeToday, keepButton, openCountedApp, row, words } from './helpers/counted-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(fakeToday);
afterEach(() => {
  vi.useRealTimers();
});

const ASKED = words('Chequing', '$2,340.17 CAD', '$2,290.17 CAD');

async function ask() {
  const app = await openCountedApp('/accounts/chq', counted('chq', 'Chequing'));
  for (const statement of row('late', 'chq', -5000, '2026-12-20')) await app.meanwhile([statement]);
  await app.lookAgain();
  await app.strip(ASKED);
  return app;
}

it('merging the Account away takes its strip, and asks nothing about the other', async () => {
  const app = await ask();
  await app.user.click(await screen.findByRole('button', { name: 'Merge into…' }));
  const picker = await screen.findByRole('dialog', { name: 'Merge "Chequing" into' });
  await app.user.click(within(picker).getByRole('button', { name: /Cash/ }));
  const confirm = await screen.findByRole('dialog', { name: 'Merge into "Cash"?' });
  await app.settle();
  await app.user.click(within(confirm).getByRole('button', { name: 'Merge' }));
  expect(await screen.findByText('Merged into Cash')).toBeInTheDocument();
  await app.noStrip();
  expect(await app.written()).toEqual([]);
});

it('closing the Account takes its strip', async () => {
  const app = await ask();
  await app.user.click(await screen.findByRole('button', { name: 'Close' }));
  const confirm = await screen.findByRole('dialog');
  await app.user.click(within(confirm).getByRole('button', { name: /^Close/ }));
  await app.noStrip();
  expect(await app.written()).toEqual([]);
});

it('stays over midnight, and "Keep balance" still writes on the counted day', async () => {
  const app = await ask();
  await act(() => vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000));
  await app.strip(ASKED);
  await app.user.click(keepButton());
  await app.noStrip();
  expect(await app.written()).toEqual([
    { account_id: 'chq', amount: 5000, direction: 'inflow', occurred_on: '2026-12-25' },
  ]);
});
