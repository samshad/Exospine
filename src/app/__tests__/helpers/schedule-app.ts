import { saveKeys, type Statement, type StartupResult } from '@/db';
import type { ReadClient } from '@/db/client/db-client';
import { failReads, PAYMENT_CHECK } from '@/db/testing';
import { act, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';

import { editedElsewhere, paidElsewhere } from './installment-elsewhere';
import { memoryStart, ONBOARDED, renderApp } from './render-app';

/** The clock the Schedule tests share: today is 2026-12-12. */
export const startClock = () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
};

type Column =
  | 'id'
  | 'title'
  | 'amount'
  | 'status'
  | 'occurred_on'
  | 'due_on'
  | 'schedule_kind'
  | 'repeat_every'
  | 'repeat_unit'
  | 'repeat_end_on'
  | 'series_id'
  | 'series_on'
  | 'next_occurrence_created'
  | 'transfer_group'
  | 'direction'
  | 'tax_amount'
  | 'equivalent_amount';

export type EntryRow = Record<Column, string | number | null>;

const COLUMNS =
  'id, title, amount, status, occurred_on, due_on, schedule_kind, repeat_every, repeat_unit, repeat_end_on, series_id, series_on, next_occurrence_created, transfer_group, direction, tax_amount, equivalent_amount';

/**
 * Renders the app at `path` over `seed`; `rows()` reads every Entry row, oldest first, and
 * `write(sql)` changes the stored data behind the open screen (another tab, auto-pay);
 * `payElsewhere(id)` pays that Installment of `installmentLoanSeed` in another tab;
 * `editElsewhere()` gives that Loan 5 Installments there, which replaces those that wait;
 * `blindChecks()` makes the check after the next loan payment fail all three times.
 */
export function openSchedule(path: string, seed: readonly Statement[] = []) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...ONBOARDED, ...seed]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  const { router } = renderApp({ path, start });
  const query = (sql: string) => opened[0]?.client.query(sql) ?? Promise.resolve([]);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const rows = () =>
    opened[0]?.client.query<EntryRow>(
      `SELECT ${COLUMNS} FROM entries ORDER BY created_at, occurred_on, id`,
    ) ?? Promise.resolve([]);
  const write = (sql: string) =>
    opened[0]?.tracker.write(saveKeys.preference('race'), [{ sql, params: [] }]);
  const elsewhere = async (change: (client: ReadClient) => Promise<readonly Statement[]>) => {
    const database = opened[0];
    if (database === undefined) throw new Error('not open');
    await database.tracker.write(saveKeys.preference('race'), await change(database.client));
  };
  const payElsewhere = (paying: string) => elsewhere((client) => paidElsewhere(client, paying));
  const editElsewhere = () => elsewhere(editedElsewhere);
  const blindChecks = () => {
    for (const { client } of opened) failReads(client, PAYMENT_CHECK, 3);
  };
  /** This tab may save no more: what it kept is dropped. */
  const stop = () =>
    act(async () => {
      opened[0]?.tracker.stop();
      await Promise.resolve();
    });
  return { user, router, rows, query, write, payElsewhere, editElsewhere, blindChecks, stop };
}

export type User = ReturnType<typeof userEvent.setup>;

/** Waits for the editor dialog named `name` and its Amount field. */
export async function editor(name: 'New entry' | 'Edit entry') {
  const dialog = await screen.findByRole('dialog', { name });
  await within(dialog).findByLabelText('Amount');
  return dialog;
}

/** Types an Amount and picks the Groceries Category: the least a new Entry needs. */
export async function fillEntry(user: User, dialog: HTMLElement, amount = '10') {
  await user.type(within(dialog).getByLabelText('Amount'), amount);
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
}

/** Chooses `label` in the Schedule control. */
export async function chooseSchedule(user: User, dialog: HTMLElement, label: string) {
  const group = within(dialog).getByRole('radiogroup', { name: 'Schedule' });
  await user.click(within(group).getByRole('radio', { name: label }));
}

/** Sets the form's own Date (not the end date) to `day`, as `YYYY-MM-DD`. */
export function setDate(dialog: HTMLElement, day: string) {
  const group = within(dialog).getByRole('group', { name: 'Date' });
  fireEvent.change(within(group).getByLabelText('Pick a date'), { target: { value: day } });
}

/** Waits for the dialog named `name` to close. */
export async function closed(name: string) {
  await vi.waitFor(() => {
    expect(screen.queryByRole('dialog', { name })).toBeNull();
  });
}

export { ONBOARDED };
