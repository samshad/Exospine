/** Q1 filed with 120.00 paid for it, and the writes that unmark it and file it again (#706). */
import {
  type CivilDate,
  type CurrencyCode,
  type FiledFigures,
  type MinorUnits,
  type TaxFiling,
  type TaxFilingId,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, vi } from 'vitest';

import type { Statement } from '../client/db-client';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { listTaxPaid } from '../repositories/tax-settlement-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { testTaxFiling } from '../testing/tax-filing-fixture';
import {
  listTaxFilings,
  useSaveTaxFiling,
  useUndoUnmarkTaxFiling,
  useUnmarkTaxFiling,
} from '../tax';
import { expense, FILING, openConvert } from './tax-convert-setup';

export const figures = (collected: number): FiledFigures => [
  {
    currency: 'CAD' as CurrencyCode,
    collected: collected as MinorUnits,
    paid: 0 as MinorUnits,
    income: 0 as MinorUnits,
    expenses: 0 as MinorUnits,
  },
];

let windows = 0;

/** The same return filed from a new window, so with its own id and opening time. */
export const again = (id: string, over: Partial<TaxFiling> = {}) =>
  testTaxFiling(id, {
    periodStart: '2026-01-01' as CivilDate,
    periodEnd: '2026-03-31' as CivilDate,
    note: `note of ${id}`,
    filedFigures: figures(777),
    createdAt: utcMillis(Date.now() + (windows += 1)),
    ...over,
  });

export async function openRefiled(more: readonly Statement[] = [], paidFirst = true) {
  const app = await openConvert(expense(), more);
  const { result } = renderHook(
    () => ({
      unmark: useUnmarkTaxFiling(),
      undo: useUndoUnmarkTaxFiling(),
      file: useSaveTaxFiling(),
    }),
    { wrapper: wrapperFor(app.database) },
  );
  const { client } = app.database;
  if (paidFirst) {
    const made = await act(() => app.make({ entry: expense(), filingId: FILING }));
    expect(made.kind).toBe('made');
  }
  const save = (filing: TaxFiling, isNew = true, replaceFigures?: FiledFigures) =>
    act(() =>
      result.current.file.mutateAsync({ filing, isNew, ...(replaceFigures && { replaceFigures }) }),
    );
  const unmark = async (id: TaxFilingId = FILING) => {
    const done = await act(() => result.current.unmark.mutateAsync({ taxFilingId: id }));
    if (done.kind !== 'deleted') throw new Error('not unmarked');
    return done.itemId;
  };
  const undo = (itemId: string) => act(() => result.current.undo.mutateAsync({ itemId }));
  const restore = async (itemId: string) => {
    const plan = await planRestoreItem(client, itemId, utcMillis(Date.now()));
    if (plan.statements.length > 0) await app.works(plan.statements);
    return plan.outcome;
  };
  const live = () => listTaxFilings(client);
  /** What each live filing shows as paid; null when it shows nothing. */
  const paid = async () => {
    const all = await listTaxPaid(client);
    return (await live()).map(({ id }) => all.get(id)?.[0]?.paid ?? null);
  };
  const bin = () => listAllBinItems(client);
  /** Runs `between` after the next plan's read and before its write. */
  const beforeNextWrite = (between: () => Promise<unknown>) => {
    const write = app.database.tracker.write.bind(app.database.tracker);
    vi.spyOn(app.database.tracker, 'write').mockImplementationOnce(async (key, statements) => {
      // `between` writes through the same tracker, past this one-time stand-in.
      await between();
      return write(key, statements);
    });
  };
  const undoPayment = app.undo;
  return { ...app, save, unmark, undo, undoPayment, restore, live, paid, bin, beforeNextWrite };
}
