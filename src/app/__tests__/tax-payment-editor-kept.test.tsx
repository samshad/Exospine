/** An edit of a tax payment whose save does not go through at once: the "Money writes" cases (#706). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import { amount, dialog, ID, openPayment } from './helpers/tax-payment-editor';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const button = (name: string) => within(dialog()).getByRole('button', { name });
const rows = (app: Awaited<ReturnType<typeof openPayment>>) =>
  app.query<{ amount: number; tax_filing_id: string }>(
    "SELECT amount, tax_filing_id FROM entries WHERE kind = 'tax-settlement'",
  );
const ONE_NEW = [{ amount: 1000, tax_filing_id: 'q3' }];

/** 10 typed over 120.00, and a Save the storage refuses. */
async function kept() {
  const app = await openPayment();
  await app.type('10');
  app.refuse();
  await app.press('Save');
  return app;
}

async function expectLocked() {
  expect(await amount()).toBeDisabled();
  expect(button('Save')).toBeDisabled();
  expect(button('Cancel')).toBeEnabled();
  expect(within(dialog()).getByText(KEPT_LINE)).toBeVisible();
}

describe('an edit whose save is kept', () => {
  it('waits locked, then closes with "Entry saved" and one row', async () => {
    const app = await kept();
    await expectLocked();
    expect(screen.queryByText('Entry saved')).toBeNull();

    await app.mend();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByText('Entry saved')).toHaveLength(1);
    expect(await rows(app)).toEqual(ONE_NEW);
  });

  it('keeps one row when the save went through and only its answer was lost', async () => {
    const app = await openPayment();
    await app.type('10');
    app.loseAnswer();
    await app.press('Save');
    await app.retry();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await rows(app)).toEqual(ONE_NEW);
  });

  it('does not bring back a row deleted before the retry', async () => {
    const app = await kept();
    await app.meanwhile([{ sql: `DELETE FROM entries WHERE id = '${ID}'` }]);
    await app.mend();
    expect(await rows(app)).toEqual([]);
  });

  it('takes no second Save, also after it was closed and opened again', async () => {
    const app = await kept();
    await app.user.click(button('Save'));
    await expectLocked();
    await app.user.click(button('Cancel'));
    await app.settle();
    await app.go(`/entries/${ID}`);
    await expectLocked();
    await app.user.click(button('Save'));

    // As a Standard Entry: the reopened editor stays, now on, with what is stored.
    await app.mend();
    expect(await rows(app)).toEqual(ONE_NEW);
    expect((await amount()).value).toBe('10.00');
    expect(await amount()).toBeEnabled();
    expect(screen.getAllByText('Entry saved')).toHaveLength(1);
  });

  it('writes nothing after "Use here" in another tab, and the next start is told', async () => {
    const app = await kept();
    app.stop();
    app.work();
    await app.settle();
    expect(await rows(app)).toEqual([{ amount: 12000, tax_filing_id: 'q3' }]);
    expect(app.unsavedAtNextStart()).toBe('1');
  });
});
