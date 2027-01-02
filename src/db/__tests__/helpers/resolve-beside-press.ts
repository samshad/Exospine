/**
 * Mark paid or Skip whose write is held in storage while something else makes the bill newer
 * (M5.5 QA3 R11). The bill is 45.00 monthly, due 5 Dec 2026; today is 10 Dec.
 */
import {
  type CategoryId,
  type Entry,
  type EntryId,
  type MinorUnits,
  planResolution,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import type { Statement } from '../../client/db-client';
import type { ResolveInput, ResolveResult } from '../../hooks/resolve-input';
import { useDeleteEntry } from '../../hooks/use-delete-writes';
import { useResolve } from '../../hooks/use-resolution-writes';
import { createEntryStatement, getEntry } from '../../repositories/entries-repository';
import { createLoanStatements } from '../../repositories/loan-writes-repository';
import { categorySeed, testCategory } from '../../testing/catalog-fixtures';
import { testLoan } from '../../testing/loan-fixture';
import { wrapperFor } from '../../testing/query-wrapper';
import { amountOf, bill, day, eid } from '../schedule-fixtures';
import { openSaves, type Saves } from './attachment-saves';
import type { World } from './sync-devices';

export const TODAY = '2026-12-10';
export const BILL = bill('e1', '2026-12-05', {
  title: 'Bill',
  amount: amountOf(4500),
  categoryId: null,
});

/** How `money` writes one Entry of the Cash Account. */
export const line = (id: string, status: string, amount: number, date: string) =>
  `${id} ${status} ${String(amount)} outflow default ${date} -`;

export async function openPress(world: World, seed: readonly Statement[] = []) {
  const app = await openSaves(world, { seed: [createEntryStatement(BILL), ...seed] });
  const hooks = renderHook(() => ({ resolve: useResolve(), remove: useDeleteEntry() }), {
    wrapper: wrapperFor(app.device.database, app.device.queryClient),
  }).result;
  return { app, hooks };
}

export type Press = Awaited<ReturnType<typeof openPress>>;

export async function rowOf(app: Saves, id: string): Promise<Entry> {
  const row = await getEntry(app.device.database.client, eid(id));
  if (!row) throw new Error(`no entry ${id}`);
  return row;
}

/** What the screen hands over: one plan for each bill, from the rows as they are read now. */
export async function inputOf(
  app: Saves,
  action: 'pay' | 'skip',
  ids: readonly string[] = ['e1'],
  paidOn: string = TODAY,
): Promise<ResolveInput> {
  const plans = [];
  for (const id of ids) {
    plans.push(
      planResolution([await rowOf(app, id)], {
        action,
        paidOn: day(paidOn),
        amount: null,
        fromNowOn: false,
        fallbackId: () => `fb-${id}`,
        stamp: 'now',
        now: utcMillis(Date.now()),
      }),
    );
  }
  return { plans, fields: RESOLUTION_FIELDS };
}

/** Sets `set` on the Entry `id` elsewhere, stamped now. */
export const changed = (id: string, set: string): Statement => ({
  sql: `UPDATE entries SET ${set}, updated_at = ? WHERE id = ?`,
  params: [Date.now(), id],
});

export interface Outcome {
  answer: ResolveResult | undefined;
  error: unknown;
}

/** A write of somebody else, as another tab stores it: past the held write and its turn. */
export type Elsewhere = (...statements: Statement[]) => Promise<unknown>;

const WRITES_ENTRIES = /^\s*(INSERT( OR \w+)? INTO|UPDATE|DELETE FROM) entries\b/i;

/** A press with nothing in its way. */
export async function pressed({ hooks }: Press, input: ResolveInput): Promise<Outcome> {
  const outcome: Outcome = { answer: undefined, error: null };
  await act(async () => {
    await hooks.current.resolve.mutateAsync(input).then(
      (answer) => (outcome.answer = answer),
      (error: unknown) => (outcome.error = error),
    );
  });
  return outcome;
}

/**
 * Presses, holds the press's write in storage, runs `between`, then lets the write go. Fails unless
 * each of `newer` was made newer than it was at the press while that write was still held.
 */
export async function pressHeld(
  { app, hooks }: Press,
  input: ResolveInput,
  between: (elsewhere: Elsewhere) => Promise<unknown>,
  newer: readonly string[] = ['e1'],
): Promise<Outcome & { writes: () => number }> {
  let open: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  let reached = false;
  let sent = 0;
  let store: Elsewhere = () => Promise.reject(new Error('no write was held'));
  app.device.disk.meanwhile(/entries/i, (client) => {
    const real = client.transaction.bind(client);
    store = (...statements) => real(statements);
    // From the held write on: every write of Entries that the Device sends.
    client.transaction = (statements, options) => {
      if (statements.some(({ sql }) => WRITES_ENTRIES.test(sql))) sent += 1;
      return real(statements, options);
    };
    reached = true;
    return gate;
  });
  const outcome: Outcome = { answer: undefined, error: null };
  let press: Promise<unknown> = Promise.resolve();
  const at = Date.now();
  await act(async () => {
    press = hooks.current.resolve.mutateAsync(input).then(
      (answer) => (outcome.answer = answer),
      (error: unknown) => (outcome.error = error),
    );
    await waitFor(() => {
      expect(reached).toBe(true);
    });
    // So that the stamp of what comes between is later than the press's, never the same.
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  await between(store);
  for (const id of newer) {
    expect((await rowOf(app, id)).updatedAt).toBeGreaterThan(at);
  }
  expect(outcome).toEqual({ answer: undefined, error: null });
  open();
  await act(() => press);
  return Object.assign(outcome, { writes: () => sent });
}

/** A borrowed 800.00 Loan of four monthly Installments of 200.00 from 5 Dec, started 1 Dec. */
let ids = 0;
export const LOAN_SEED = [
  ...categorySeed([testCategory({ id: 'counted' as CategoryId, name: 'Car costs' })]),
  ...createLoanStatements(
    testLoan({
      direction: 'borrowed',
      principal: 80000 as MinorUnits,
      planKind: 'installments',
      installmentCount: 4,
      intervalCount: 1,
      intervalUnit: 'monthly',
      firstDueDate: day('2026-12-05'),
      countedCategoryId: 'counted' as CategoryId,
    }),
    day('2026-12-01'),
    () => `r${String((ids += 1))}` as EntryId,
    utcMillis(1),
  ),
];

/** "status date amount" of the Loan's rows, by date. */
export const loanRows = async (app: Saves) =>
  (
    await app.device.database.client.query<Record<string, string | number>>(
      `SELECT status, occurred_on, amount FROM entries WHERE loan_id IS NOT NULL
       ORDER BY occurred_on`,
    )
  ).map((row) => `${String(row.status)} ${String(row.occurred_on)} ${String(row.amount)}`);
