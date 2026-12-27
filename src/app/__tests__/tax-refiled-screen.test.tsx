// @vitest-environment jsdom
/** The Tax page after a paid period is unmarked and marked as filed again (#706). */
import { entrySeed } from '@/db/testing';
import type { MinorUnits } from '@/domain';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { startClock } from './helpers/schedule-app';
import { purchase, sale, taxSeed } from './helpers/tax-entry-seed';
import { markButton, open, press, q3, report, settle } from './helpers/tax-filing-screen';
import { drawn, figure, paidLinesShown, recordButtons } from './helpers/tax-payment-seed';

beforeEach(startClock);
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const m = (n: number) => n as MinorUnits;

it('stamps a filing with the time its window was opened, at every press', async () => {
  const app = open();
  await app.user.click(await markButton());
  await screen.findByRole('dialog');
  const opened = Date.now();
  vi.setSystemTime(new Date(opened + 3_600_000));
  await press(app, 'Mark Filed');
  await drawn();

  const [row] = (await app.run('SELECT created_at FROM tax_filings')) as { created_at: number }[];
  expect(row?.created_at).toBeLessThanOrEqual(opened);
});

it('shows the payment again and offers no second one', async () => {
  const trade = [
    sale('Invoice', { amount: m(115000), taxAmount: m(15000) }),
    purchase('Supplies', { amount: m(23000), taxAmount: m(3000) }),
  ];
  const app = open(undefined, {
    only: taxSeed(q3({ filedFigures: [figure(12000)] }), ...entrySeed(trade)),
  });
  await drawn();
  await app.user.click(
    await within(await report()).findByRole('button', { name: /^Record payment/ }),
  );
  await within(await screen.findByRole('dialog')).findByLabelText('Amount');
  await settle();
  await press(app, 'Save');
  await waitFor(() => {
    expect(paidLinesShown()).toHaveLength(1);
  });
  const paid = paidLinesShown();
  const buttons = recordButtons();

  await app.user.click(screen.getByRole('button', { name: /^Unmark/ }));
  await app.user.click(await markButton());
  await press(app, 'Mark Filed');
  await drawn();

  await waitFor(() => {
    expect(paidLinesShown()).toEqual(paid);
  });
  expect(recordButtons()).toEqual(buttons);
});
