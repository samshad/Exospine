/** #707 row 15: Back and Reload on Edit loan, and the new amount after a Reload. */
import { createMemoryClient, createMemoryStorage } from '@/db/testing';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import {
  accountLoan,
  chequingPayment,
  EDIT_PATH,
  setLoanClock,
} from './helpers/loan-amount-fix-setup';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
setLoanClock();

/** The app over one device's data; `reload` starts it afresh over what was stored. */
async function openDevice() {
  const client = await createMemoryClient();
  const storage = createMemoryStorage();
  const open = () => Promise.resolve(client);
  const seed = [...ONBOARDED, ...accountLoan(), ...chequingPayment(10000)];
  const { router } = renderApp({
    path: EDIT_PATH,
    from: '/plan/loans',
    start: memoryStart(seed, storage, open),
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await screen.findByDisplayValue('Loan to Sam');
  return {
    client,
    router,
    user,
    reload: () => {
      cleanup();
      renderApp({ path: EDIT_PATH, start: memoryStart([], storage, open) });
    },
  };
}

const amount = () =>
  within(screen.getByRole('dialog', { name: 'Edit loan' })).getByLabelText<HTMLInputElement>(
    'Loan amount',
  );
const reloadAsks = () => !fireEvent(window, new Event('beforeunload', { cancelable: true }));
const UNSAVED = 'You have unsaved changes in this loan.';

async function type(app: Awaited<ReturnType<typeof openDevice>>, text: string) {
  await app.user.clear(amount());
  await app.user.type(amount(), text);
}

it('row 15: Back with a typed amount asks, and keeps it', async () => {
  const app = await openDevice();
  await type(app, '900');
  await app.router.navigate(-1);
  expect(await screen.findByText(UNSAVED)).toBeVisible();
  await app.user.click(screen.getByRole('button', { name: 'Keep Editing' }));
  await waitFor(() => {
    expect(screen.queryByText(UNSAVED)).toBeNull();
  });
  expect(amount()).toHaveValue('900');
  expect(app.router.state.location.pathname).toBe(EDIT_PATH);
});

it('row 15: Back with an untouched form leaves at once', async () => {
  const app = await openDevice();
  await app.router.navigate(-1);
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Edit loan' })).toBeNull();
  });
  expect(screen.queryByText(UNSAVED)).toBeNull();
  expect(app.router.state.location.pathname).toBe('/plan/loans');
});

it.each(['Loan amount', 'Loan name', null])(
  'row 15: Reload with %s typed is not held, as for any field of this editor',
  async (label) => {
    const app = await openDevice();
    if (label !== null) await app.user.type(screen.getByLabelText(label), '9');
    expect(reloadAsks()).toBe(false);
    expect(await app.client.query('SELECT principal FROM loans')).toEqual([{ principal: 100000 }]);
  },
);

it('row 15: after Save and Reload the new amount shows', async () => {
  const app = await openDevice();
  await type(app, '900');
  await app.user.click(screen.getByRole('button', { name: /^Save$/ }));
  await screen.findByText('Saved.');
  app.reload();
  await screen.findByDisplayValue('Loan to Sam');
  await waitFor(() => {
    expect(amount().value.replace(/,/g, '')).toBe('900.00');
  });
});
