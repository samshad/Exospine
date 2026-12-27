// @vitest-environment jsdom
/** "Paid" on the open Tax page follows each save, delete and Undo (#706). */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { startClock } from './helpers/schedule-app';
import { type App, PAGE, press, report } from './helpers/tax-filing-screen';
import { drawn, figure, openPaid, paidLinesShown } from './helpers/tax-payment-seed';

let app: App;
beforeEach(startClock);
afterEach(() => {
  app.controlled.stop();
  cleanup();
  vi.useRealTimers();
});

const PART = ['Paid $100.00 CAD, $20.00 CAD left'];

async function payPart() {
  await app.user.click(
    await within(await report()).findByRole('button', { name: /^Record payment/ }),
  );
  const amount = await within(await screen.findByRole('dialog')).findByLabelText('Amount');
  await waitFor(() => {
    expect(amount).toHaveValue('120.00');
  });
  await app.user.clear(amount);
  await app.user.type(amount, '100');
  await press(app, 'Save');
}

const shows = (lines: string[]) =>
  waitFor(() => {
    expect(paidLinesShown()).toEqual(lines);
  });
const goTo = (path: string) =>
  act(async () => {
    await app.router.navigate(path);
  });

it('follows a saved payment, its delete and the Undo of it', async () => {
  app = openPaid([figure(12000)]);
  await drawn();
  expect(paidLinesShown()).toEqual([]);

  await payPart();
  await shows(PART);

  await goTo('/entries');
  await app.user.click(await screen.findByRole('checkbox', { name: /^Select Tax payment, / }));
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  await screen.findByRole('button', { name: 'Undo' });
  await goTo(PAGE);
  await drawn();
  await shows([]);

  // The Undo is pressed with the Tax page open.
  await app.user.click(screen.getByRole('button', { name: 'Undo' }));
  await shows(PART);
});

it('leaves out a payment that still waits to be saved', async () => {
  app = openPaid([figure(12000)]);
  await drawn();
  await app.run(`CREATE TRIGGER no_payment BEFORE INSERT ON entries
    BEGIN SELECT RAISE(ABORT, 'storage full'); END`);

  await payPart();

  expect(await screen.findAllByText('1 change not saved. Retrying…')).not.toHaveLength(0);
  expect(paidLinesShown()).toEqual([]);

  await app.run('DROP TRIGGER no_payment');
  // The Save Tracker tries what it kept again after the next write.
  await act(() => app.controlled.write([{ sql: 'DELETE FROM entries WHERE 0', params: [] }]));
  await shows(PART);
});
