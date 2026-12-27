import type { CivilDate } from '@/domain';
import { DeclinedWriteError, isRetryingSave } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { blockOf } from './financed-tax-setup';
import { openRestoreApp, Q2 } from './store-financed-restore-setup';
import { financedLoan, STUDIO } from './store-financed-save-setup';

describe('Delete of a whole Loan whose start was filed (#710)', () => {
  it('asks once, and "Go back" deletes nothing', async () => {
    const app = await openRestoreApp();
    const [before, block] = [await app.stored(), await blockOf(app.client)];
    app.ask.mockResolvedValueOnce(false);
    await expect(app.removeLoan()).rejects.toThrow(DeclinedWriteError);
    expect(await app.stored()).toEqual(before);
    expect(await blockOf(app.client)).toEqual(block);

    expect(await app.asks(app.removeLoan)).toBe(1);
    expect(await app.bin()).toHaveLength(1);
    expect(await blockOf(app.client)).not.toEqual(block);
  });

  it('shows the refusal of a Loan in use, never the question', async () => {
    const app = await openRestoreApp();
    await app.write(
      entrySeed([
        loanRow('paid', financedLoan().id, 'loan-payment', 1000, {
          occurredOn: '2026-05-01' as CivilDate,
          bookId: STUDIO,
        }),
      ]),
    );
    const before = app.ask.mock.calls.length;
    expect((await app.removeLoan()).kind).toBe('refused');
    expect(app.ask.mock.calls.length).toBe(before);
  });

  it('asks once for a delete that waits for the storage, and deletes once', async () => {
    const app = await openRestoreApp();
    const before = app.ask.mock.calls.length;
    app.disk.failing = true;
    await expect(app.removeLoan()).rejects.toSatisfy(isRetryingSave);
    app.disk.failing = false;
    await act(async () => {
      await app.tracker.settle(5000);
    });
    expect(await app.bin()).toHaveLength(1);
    expect(app.ask.mock.calls.length - before).toBe(1);
  });

  it('does not ask in a period that is not filed, or without tax', async () => {
    const later = await openRestoreApp(Q2);
    expect(await later.asks(later.removeLoan)).toBe(0);
    const untaxed = await openRestoreApp();
    await untaxed.write([
      {
        sql: `UPDATE entries SET tax_amount = NULL, tax_rate = NULL WHERE id = ?`,
        params: [untaxed.startId],
      },
    ]);
    expect(await untaxed.asks(untaxed.removeLoan)).toBe(0);
    expect(await untaxed.bin()).toHaveLength(1);
  });

  it('does not ask for a Loan in a Home Book', async () => {
    const app = await openRestoreApp();
    await app.write([{ sql: `UPDATE books SET kind = 'home' WHERE id = ?`, params: [STUDIO] }]);
    expect(await app.asks(app.removeLoan)).toBe(0);
  });
});
