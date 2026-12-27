/** A Restore of a tax payment that waits holds the filing, as a delete and an Undo do (#706). */
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed } from '@/db/testing';
import { buildDeleteBundle, type Entry, type EntryId, utcMillis } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget } from './helpers/bin-app';
import { startClock } from './helpers/schedule-app';
import { PAGE } from './helpers/tax-filing-screen';
import { amountField, openTaxPage, pressRecord, type TaxPageApp } from './helpers/tax-payment';
import { payment } from './helpers/tax-payment-editor';

const BIN = '/settings/recently-deleted';

let opened: TaxPageApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const paid = (id: string, amount: number) =>
  payment({ id: id as EntryId, accountId: 'sav' as never }, amount);

/** 30.00 of 150.00 is collected back, so 120.00 is owed; `deleted` went in one delete action. */
async function openBin(...deleted: Entry[]) {
  const app = await openTaxPage({
    collected: 15000,
    paid: 3000,
    seed: [
      ...entrySeed(deleted),
      ...deleteBundleStatements(
        buildDeleteBundle(deleted.map(entryTarget), utcMillis(Date.now()), 'd1'),
      ),
    ],
  });
  opened = app;
  await app.go(BIN);
  return app;
}

async function press(app: TaxPageApp, name: string) {
  await app.user.click(await screen.findByRole('button', { name }));
  await app.settle();
}

async function record(app: TaxPageApp) {
  await app.go(PAGE);
  await pressRecord(app, 'Record payment');
}

/** Saved late: the window never offers the old 120.00 on the way, then offers what is left. */
async function mendOffers(app: TaxPageApp, left: string) {
  const shown: string[] = [];
  const watcher = new MutationObserver(() => shown.push(amountField().value));
  watcher.observe(amountField(), { attributes: true });
  await app.mend();
  await app.settle();
  await waitFor(() => {
    expect(amountField()).toHaveValue(left);
  });
  watcher.disconnect();
  expect(shown).not.toContain('120.00');
}

describe('While a Restore of a tax payment waits to be saved', () => {
  it('opens empty after Restore, then offers what is left', async () => {
    const app = await openBin(paid('tax-1', 10000));
    app.refuse();
    await press(app, 'Restore');

    await record(app);
    expect(amountField()).toHaveValue('');
    await mendOffers(app, '20.00');
  });

  it('opens empty after Restore all, then offers what is left', async () => {
    const app = await openBin(paid('tax-1', 6000), paid('tax-2', 4000));
    app.refuse();
    await press(app, 'Restore all');

    await record(app);
    expect(amountField()).toHaveValue('');
    await mendOffers(app, '20.00');
  });

  it('frees the filing when the storage refuses for good', async () => {
    const app = await openBin(paid('tax-1', 10000));
    app.refuseForGood();
    await press(app, 'Restore');

    await record(app);
    await waitFor(() => {
      expect(amountField()).toHaveValue('120.00');
    });
  });

  it('frees the filing when a waiting Restore is refused at a later try', async () => {
    const app = await openBin(paid('tax-1', 10000));
    app.refuse();
    await press(app, 'Restore');
    await record(app);
    expect(within(screen.getByRole('dialog')).getByLabelText('Amount')).toHaveValue('');

    app.refuseForGood();
    await app.retry();
    await app.settle();
    await waitFor(() => {
      expect(amountField()).toHaveValue('120.00');
    });
  });
});
