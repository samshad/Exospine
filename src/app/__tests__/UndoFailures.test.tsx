/** Undo of an Installment payment while storage fails, from each place that offers it. */
import { failReads, UNDO_CHECK } from '@/db/testing';
import { loanUndoRefusedText } from '@/domain';
import { LOAN_UNCHECKED_TEXT, LOAN_UNDO_FAILED_TEXT } from '@/domain/loans/loan-pay-text';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loanAmounts } from './helpers/loan-amounts';
import { openPayment, WAYS } from './helpers/payment-app';
import { FAULTS } from './helpers/payment-faults';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const LINE = '1 change not saved. Retrying…';
/** The three tries of a check take 1.5 s. */
const CHECKED = { timeout: 4000 };
const UNDONE = { paid: 0, waiting: 4 };
const PAID = { paid: 1, waiting: 3 };

/** Pays one Installment in `way`; `pressUndo` presses the Undo of its toast. */
async function paid(way: (typeof WAYS)[number]) {
  const app = await openPayment(way);
  expect(await app.press()).toBe('pressed');
  const button = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  app.forget();
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return { ...app, pressUndo: () => user.click(button) };
}

// Nobody presses Auto-pay, so it offers no Undo.
describe.each(WAYS.filter((way) => way !== 'Auto-pay'))('Undo after %s', (way) => {
  it('whose check fails three times says so, not that nothing was changed', async () => {
    const { storage, pressUndo, said, counts, settle } = await paid(way);
    failReads(storage.reads, UNDO_CHECK, 3);
    await pressUndo();
    await vi.waitFor(() => {
      expect(said()).toEqual([LOAN_UNCHECKED_TEXT]);
    }, CHECKED);
    await settle();
    expect(said()).toEqual([LOAN_UNCHECKED_TEXT]);
    expect(await counts()).toEqual(UNDONE);
  });

  /** Undo while storage refuses writes: the line shows and nothing claims that it failed. */
  const kept = async () => {
    const app = await paid(way);
    const mend = FAULTS['the write, at once'](app.storage);
    await app.pressUndo();
    await vi.waitFor(() => {
      expect(app.said()).toContain(LINE);
    });
    expect(app.said()).not.toContain(LOAN_UNDO_FAILED_TEXT);
    mend();
    app.forget();
    return app;
  };

  it('that was kept and then held back says why', async () => {
    const { storage, retry, settle, said, counts } = await kept();
    await storage.writes.transaction([
      { sql: "UPDATE entries SET updated_at = updated_at + 1 WHERE status = 'posted'" },
    ]);
    await retry();
    await settle();
    expect(said()).toEqual([loanUndoRefusedText('changed')]);
    expect(await counts()).toEqual(PAID);
  });

  it('that was kept while the paid row was deleted changes nothing and says why', async () => {
    const { storage, retry, settle, said } = await kept();
    await storage.writes.transaction([
      { sql: "DELETE FROM entries WHERE status = 'posted' AND kind = 'loan-payment'" },
    ]);
    await retry();
    await settle();
    expect(said()).toEqual([loanUndoRefusedText('already-undone')]);
    // The paid Installment does not come back alone.
    expect(await loanAmounts(storage.writes)).toEqual({ paid: [], waiting: [25000, 25000, 25000] });
  });

  it('that was kept while the Loan was deleted changes nothing and says why', async () => {
    const { storage, retry, settle, said, counts } = await kept();
    await storage.writes.transaction([
      { sql: "DELETE FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'" },
      { sql: "DELETE FROM loans WHERE id = 'l1'" },
    ]);
    await retry();
    await settle();
    expect(said()).toEqual([loanUndoRefusedText('changed')]);
    // No Installment comes back alone.
    expect((await counts()).waiting).toBe(0);
  });

  it('that was saved but lost its answer is done once and stays quiet', async () => {
    const { storage, pressUndo, retry, settle, said, forget } = await paid(way);
    const mend = FAULTS['only the answer of a saved write'](storage);
    await pressUndo();
    await vi.waitFor(() => {
      expect(said()).toContain(LINE);
    });
    expect(said()).not.toContain(LOAN_UNDO_FAILED_TEXT);
    mend();
    forget();
    await retry();
    await settle();
    expect(said()).toEqual([]);
    expect(await loanAmounts(storage.writes)).toEqual({
      paid: [],
      waiting: [25000, 25000, 25000, 25000],
    });
  });

  it('that was kept and lands late stays quiet', async () => {
    const { retry, settle, said, counts } = await kept();
    await retry();
    await settle();
    expect(said()).toEqual([]);
    expect(await counts()).toEqual(UNDONE);
  });

  it('that was kept and cannot be checked says so once', async () => {
    const { storage, retry, settle, said, counts } = await kept();
    failReads(storage.reads, UNDO_CHECK, 3);
    await retry();
    await vi.waitFor(() => {
      expect(said()).toEqual([LOAN_UNCHECKED_TEXT]);
    }, CHECKED);
    await settle();
    expect(said()).toEqual([LOAN_UNCHECKED_TEXT]);
    expect(await counts()).toEqual(UNDONE);
  });
});
