/** "Make it a tax payment" (#706) and its Undo when storage does not answer as it should. */
import { isRetryingSave, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { listTaxPaid } from '../repositories/tax-settlement-repository';
import {
  type ConvertApp,
  converted,
  expense,
  FILING,
  openConvert,
  withoutStamp,
} from './tax-convert-setup';

const press = () => ({ entry: expense(), filingId: FILING });

/** The press ends with the change kept; `settled` resolves once it is stored. */
async function kept<T>(write: () => Promise<T>): Promise<{ settled: Promise<unknown> }> {
  const error: unknown = await act(() => write().catch((caught: unknown) => caught));
  if (!isRetryingSave(error)) throw new Error('not kept');
  return { settled: error.settled };
}

/** What `onLate` heard of the kept change, once it was stored. */
async function late(app: ConvertApp, settled: Promise<unknown>): Promise<unknown> {
  await act(() => settled);
  return app.onLate.mock.calls[0]?.[0];
}

/** Every read fails from the moment the next write is stored. */
function cannotCheck(app: ConvertApp) {
  app.client.transaction = async (statements) => {
    app.client.transaction = app.works;
    await app.works(statements);
    app.database.client.query = () => Promise.reject(new Error('unreadable'));
  };
}

/** Reads the row past the broken client. */
const reading = (app: ConvertApp) => {
  const read = app.database.client.query.bind(app.database.client);
  return async () => {
    app.database.client.query = read;
    return app.stored();
  };
};

/** How often the write itself was stored or sent again. */
const sends = (app: ConvertApp) => {
  const spy = vi.fn(app.works);
  app.client.transaction = async (statements) => {
    app.client.transaction = spy;
    await spy(statements);
    throw new Error('answer lost');
  };
  return spy;
};

describe('the write of a tax payment (#706)', () => {
  it('is stored once, after storage refused it', async () => {
    const app = await openConvert();
    const before = await app.stored();
    app.refuse();
    const { settled } = await kept(() => app.make(press()));
    expect(await app.stored()).toEqual(before);
    await act(app.mend);
    expect(await late(app, settled)).toMatchObject({ kind: 'made' });
    expect(withoutStamp(await app.stored())).toEqual(withoutStamp(converted(before)));
    expect(app.onLate).toHaveBeenCalledOnce();
  });

  it('is not written twice when its answer is lost', async () => {
    const app = await openConvert();
    const spy = sends(app);
    const { settled } = await kept(() => app.make(press()));
    const first = await app.stored();
    expect(first).toMatchObject({ kind: 'tax-settlement' });
    await act(app.mend);
    await settled;
    await act(() => app.database.tracker.write('entry:again', spy.mock.calls[0]?.[0] ?? []));
    expect(await app.stored()).toEqual(first);
  });

  it('says it could not check, and gives no Undo, when the check cannot be read', async () => {
    const app = await openConvert();
    const stored = reading(app);
    cannotCheck(app);
    await expect(act(() => app.make(press()))).rejects.toBeInstanceOf(UncheckedSaveError);
    expect(await stored()).toMatchObject({ kind: 'tax-settlement', tax_filing_id: FILING });
  });

  it('keeps the link of a filing that is unmarked before the retry', async () => {
    const app = await openConvert();
    app.refuse();
    const { settled } = await kept(() => app.make(press()));
    await app.run('DELETE FROM tax_filings');
    await act(app.mend);
    expect(await late(app, settled)).toMatchObject({ kind: 'made' });
    expect(await app.stored()).toMatchObject({ tax_filing_id: FILING });
    expect((await listTaxPaid(app.database.client)).get(FILING)).toHaveLength(1);
  });

  it('does not bring back a row that is deleted before the retry', async () => {
    const app = await openConvert();
    app.refuse();
    const { settled } = await kept(() => app.make(press()));
    await app.run('DELETE FROM entries');
    await act(app.mend);
    expect(await late(app, settled)).toEqual({ kind: 'changed' });
    expect(await app.stored()).toBeUndefined();
  });
});

describe('the Undo of a tax payment (#706)', () => {
  async function payment(over: Parameters<typeof expense>[0] = {}) {
    const app = await openConvert(expense(over));
    const before = await app.stored();
    const undo = await act(() => app.make({ entry: expense(over), filingId: FILING }));
    if (undo.kind !== 'made') throw new Error('not made');
    return { app, before, undo: undo.undo, paid: await app.stored() };
  }

  it('restores the expense once, after storage refused it', async () => {
    const { app, before, undo, paid } = await payment();
    app.refuse();
    const { settled } = await kept(() => app.undo(undo));
    expect(await app.stored()).toEqual(paid);
    await act(app.mend);
    expect(await late(app, settled)).toEqual({ kind: 'undone' });
    expect(withoutStamp(await app.stored())).toEqual(withoutStamp(before));
  });

  it('is not written twice when its answer is lost', async () => {
    const { app, before, undo } = await payment();
    const spy = sends(app);
    const { settled } = await kept(() => app.undo(undo));
    const first = await app.stored();
    expect(withoutStamp(first)).toEqual(withoutStamp(before));
    await act(app.mend);
    await settled;
    await act(() => app.database.tracker.write('entry:again', spy.mock.calls[0]?.[0] ?? []));
    expect(await app.stored()).toEqual(first);
  });

  it('says it could not check when the check cannot be read', async () => {
    const { app, before, undo } = await payment();
    const stored = reading(app);
    cannotCheck(app);
    await expect(act(() => app.undo(undo))).rejects.toBeInstanceOf(UncheckedSaveError);
    expect(withoutStamp(await stored())).toEqual(withoutStamp(before));
  });

  it.each([
    ['the payment is edited', 'UPDATE entries SET amount = 1, updated_at = updated_at + 1'],
    ['the Category is deleted', "DELETE FROM categories WHERE id = 'food'"],
    ['the Budget is deleted', "DELETE FROM budgets WHERE id = 'budget-1'"],
  ])('writes nothing when %s before the retry', async (_, sql) => {
    const { app, undo } = await payment({ manualBudgetId: 'budget-1' });
    app.refuse();
    const { settled } = await kept(() => app.undo(undo));
    await app.run(sql);
    const before = await app.stored();
    await act(app.mend);
    expect(await late(app, settled)).toEqual({ kind: 'changed' });
    expect(await app.stored()).toEqual(before);
  });
});
