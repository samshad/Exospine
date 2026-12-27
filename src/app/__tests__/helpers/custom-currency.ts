import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';

import type { StartupResult } from '@/db';

import { controlledStart } from './controlled-start';
import { ONBOARDED } from './render-app';

export const LIST_READ = /FROM custom_currencies ORDER BY/;

export const custom = (id: string, code: string, exponent: number) => ({
  sql: `INSERT INTO custom_currencies (id, code, name, symbol, exponent, created_at, updated_at)
    VALUES (?, ?, ?, '', ?, 0, 0)`,
  params: [id, code, code, exponent],
});

export const ptsIsMain = (exponent = 0) => [
  ...ONBOARDED,
  custom('pts', 'PTS', exponent),
  { sql: "UPDATE synced_settings SET value = 'PTS' WHERE key = 'mainCurrency'" },
];

type Ready = Extract<StartupResult, { kind: 'ready' }>['database'];

/** A controlled start that keeps the database, to read back what a form stored. */
export function watched(seed: Parameters<typeof controlledStart>[0]) {
  const c = controlledStart(seed);
  const held: { database: Ready | null } = { database: null };
  const start = async () => {
    const result = await c.start();
    if (result.kind === 'ready') held.database = result.database;
    return result;
  };
  const database = () => {
    if (held.database === null) throw new Error('not started');
    return held.database;
  };
  return { ...c, start, database };
}

/** Matches reads of the Custom Currency list, and tells whether one was tried. */
export function listReads() {
  const match = new RegExp(LIST_READ);
  const tried = vi.spyOn(match, 'test');
  const wasTried = () =>
    waitFor(() => {
      expect(tried.mock.results.some((result) => result.value === true)).toBe(true);
    });
  return { match, wasTried };
}

/** A read that waits until `release` is called. */
export function heldRead() {
  let release = (): void => undefined;
  const until = new Promise<void>((resolve) => {
    release = () => {
      resolve();
    };
  });
  return {
    until,
    release: () => {
      release();
    },
  };
}

export async function storedAmounts(
  app: ReturnType<typeof watched>,
  table: 'budgets' | 'goals',
): Promise<number[]> {
  const column = table === 'budgets' ? 'amount' : 'target_amount';
  const rows = await app
    .database()
    .client.query<{ amount: number }>(`SELECT ${column} AS amount FROM ${table}`);
  return rows.map((row) => row.amount);
}

const FORMS = {
  budgets: { dialog: 'New budget', name: 'Budget name', amount: 'Amount' },
  goals: { dialog: 'New goal', name: 'Goal name', amount: 'Target amount' },
} as const;

export const newForm = (table: keyof typeof FORMS) =>
  screen.queryByRole('dialog', { name: FORMS[table].dialog });

export async function fillForm(table: keyof typeof FORMS) {
  const user = userEvent.setup();
  const form = FORMS[table];
  await screen.findByRole('dialog', { name: form.dialog });
  await user.type(await screen.findByLabelText(form.name), 'Fun');
  await user.type(screen.getByLabelText(form.amount), '500');
  return user;
}

export async function pressSaveAndRead(
  app: ReturnType<typeof watched>,
  table: keyof typeof FORMS,
  user: ReturnType<typeof userEvent.setup>,
) {
  await user.click(screen.getByRole('button', { name: /^Save$/ }));
  await waitFor(async () => {
    expect(await storedAmounts(app, table)).toHaveLength(1);
  });
  return storedAmounts(app, table);
}

/** Types 500 in the open form and presses Save. */
export async function save500(app: ReturnType<typeof watched>, table: keyof typeof FORMS) {
  return pressSaveAndRead(app, table, await fillForm(table));
}
