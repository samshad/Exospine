/** A changed payment that waits: an edit, a delete and the Undo of a delete hold the filing (#706). */
import { entrySeed } from '@/db/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';
import { PAGE } from './helpers/tax-filing-screen';
import { amountField, openTaxPage, pressRecord, type TaxPageApp } from './helpers/tax-payment';
import { ID, payment } from './helpers/tax-payment-editor';

let opened: TaxPageApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const inDialog = () => within(screen.getByRole('dialog'));
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
const click = async (app: TaxPageApp, name: string) => {
  await app.user.click(await screen.findByRole('button', { name }));
  await app.settle();
};

/** 100.00 of the 120.00 owed is paid. */
async function paidPart() {
  const app = await openTaxPage({
    collected: 15000,
    paid: 3000,
    seed: entrySeed([payment({ accountId: 'sav' as never }, 10000)]),
  });
  opened = app;
  await screen.findByText('Paid $100.00 CAD, $20.00 CAD left');
  return app;
}

async function openEditor(app: TaxPageApp) {
  await app.go(`/entries/${ID}`);
  await within(await screen.findByRole('dialog')).findByLabelText('Amount');
  await app.settle();
}

/** The window of the filing, opened from the Tax page. */
async function record(app: TaxPageApp) {
  await app.go(PAGE);
  await pressRecord(app, 'Record payment');
}

/** The edit to 120.00, refused by the storage, and the editor left. */
async function waitingEdit() {
  const app = await paidPart();
  await openEditor(app);
  await app.user.clear(amountField());
  await app.user.type(amountField(), '120');
  app.refuse();
  await click(app, 'Save');
  await inDialog().findByText(KEPT_LINE);
  await click(app, 'Cancel');
  await closed();
  return app;
}

async function waitingDelete() {
  const app = await paidPart();
  await openEditor(app);
  app.refuse();
  await click(app, 'Delete');
  await closed();
  return app;
}

/** The delete is stored; its Undo waits. */
async function waitingUndo() {
  const app = await paidPart();
  await openEditor(app);
  await click(app, 'Delete');
  await closed();
  app.refuse();
  await click(app, 'Undo');
  return app;
}

/** The amount never shows the whole 120.00 on the way. */
async function mendWatched(app: TaxPageApp) {
  const shown: string[] = [];
  const watcher = new MutationObserver(() => shown.push(amountField().value));
  watcher.observe(amountField(), { attributes: true });
  await app.mend();
  await app.settle();
  watcher.disconnect();
  return shown;
}

describe('While a change of a payment waits to be saved', () => {
  it('opens empty after an edit, and stays empty once nothing is left', async () => {
    const app = await waitingEdit();
    await record(app);
    expect(amountField()).toHaveValue('');
    expect(await mendWatched(app)).not.toContain('20.00');
    expect(await screen.findByText('Paid $120.00 CAD')).toBeInTheDocument();
    expect(amountField()).toHaveValue('');
  });

  it('opens empty after a delete, then offers the full amount', async () => {
    const app = await waitingDelete();
    await record(app);
    expect(amountField()).toHaveValue('');
    await mendWatched(app);
    await waitFor(() => {
      expect(amountField()).toHaveValue('120.00');
    });
  });

  it('opens empty after an Undo of a delete, then offers what is left', async () => {
    const app = await waitingUndo();
    await record(app);
    expect(amountField()).toHaveValue('');
    expect(await mendWatched(app)).not.toContain('120.00');
    await waitFor(() => {
      expect(amountField()).toHaveValue('20.00');
    });
  });

  it('opens empty after the Undo of a delete in the Selection bar', async () => {
    const app = await paidPart();
    await app.go('/entries');
    await app.user.click(await screen.findByRole('checkbox', { name: /^Select Tax payment, / }));
    await click(app, 'Delete');
    app.refuse();
    await click(app, 'Undo');
    await record(app);
    expect(amountField()).toHaveValue('');
    expect(await mendWatched(app)).not.toContain('120.00');
    await waitFor(() => {
      expect(amountField()).toHaveValue('20.00');
    });
  });

  it('frees the filing of a row that a delete in the Selection bar skipped', async () => {
    const app = await paidPart();
    await app.go('/entries');
    await app.user.click(await screen.findByRole('checkbox', { name: /^Select Tax payment, / }));
    await app.meanwhile([{ sql: "UPDATE accounts SET is_closed = 1 WHERE id = 'sav'" }]);
    await click(app, 'Delete');
    await record(app);
    expect(await screen.findByText('Paid $100.00 CAD, $20.00 CAD left')).toBeInTheDocument();
    expect(amountField()).toHaveValue('20.00');
  });

  it('opens empty after a delete in the Selection bar', async () => {
    const app = await paidPart();
    await app.go('/entries');
    await app.user.click(await screen.findByRole('checkbox', { name: /^Select Tax payment, / }));
    app.refuse();
    await click(app, 'Delete');
    await record(app);
    expect(amountField()).toHaveValue('');
    await mendWatched(app);
    await waitFor(() => {
      expect(amountField()).toHaveValue('120.00');
    });
  });

  it.each([
    ['edit', waitingEdit],
    ['delete', waitingDelete],
  ])('frees the filing when the %s failed for good', async (_, leave) => {
    const app = await leave();
    app.stop();
    await app.settle();
    await record(app);
    expect(amountField()).toHaveValue('20.00');
  });
});
