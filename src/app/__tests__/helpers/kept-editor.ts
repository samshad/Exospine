import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
  testTransfer,
} from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type GoalId,
  type MinorUnits,
} from '@/domain';
import { screen, within } from '@testing-library/react';

import { openKeptApp } from './kept-app';

export type KeptApp = Awaited<ReturnType<typeof openKeptApp>>;

const WAITS = {
  status: 'scheduled',
  scheduleKind: 'upcoming',
  occurredOn: '2026-12-20' as CivilDate,
  dueOn: '2026-12-20' as CivilDate,
} as const;

const SEED = [
  ...categorySeed([
    testCategory({ id: 'cat-pay' as CategoryId, name: 'Side income', kind: 'income' }),
  ]),
  accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
  accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings' })),
  goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
  ...entrySeed([
    testEntry({ id: 'old' as EntryId, title: 'Bread', amount: 700 as MinorUnits }),
    testEntry({
      id: 'due' as EntryId,
      title: 'Rent',
      amount: 900 as MinorUnits,
      status: 'scheduled',
      scheduleKind: 'upcoming',
      occurredOn: '2026-12-20' as CivilDate,
      dueOn: '2026-12-20' as CivilDate,
    }),
    testEntry({
      id: 'rep' as EntryId,
      title: 'Phone',
      amount: 500 as MinorUnits,
      status: 'scheduled',
      scheduleKind: 'repeating',
      occurredOn: '2026-12-10' as CivilDate,
      dueOn: '2026-12-10' as CivilDate,
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: 's1',
      seriesOn: '2026-12-10' as CivilDate,
    }),
    testEntry({
      id: 'wage' as EntryId,
      title: 'Wage',
      direction: 'inflow',
      categoryId: 'cat-pay' as CategoryId,
      amount: 800 as MinorUnits,
      ...WAITS,
    }),
    ...testTransfer('mv', 'chq' as AccountId, DEFAULT_ACCOUNT_ID, {
      amount: 600 as MinorUnits,
      ...WAITS,
    }),
  ]),
];

export const queryEditor = () => screen.queryByRole('dialog', { name: /entry$/ });
export const inEditor = () => within(screen.getByRole('dialog', { name: /entry$/ }));
export const amountField = () => inEditor().getByLabelText<HTMLInputElement>('Amount');
export const button = (name: string) => inEditor().getByRole('button', { name });

/** Opens the editor at `path`, over the page `from` when it is given. */
export async function openEditor(path: string, from?: string): Promise<KeptApp> {
  const app = await openKeptApp(from ?? path, SEED);
  if (from !== undefined) {
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await app.go(path);
  }
  await within(await screen.findByRole('dialog', { name: /entry$/ })).findByLabelText('Amount');
  await app.settle();
  return app;
}

export async function typeAmount({ user }: KeptApp, text: string) {
  await user.clear(amountField());
  await user.type(amountField(), text);
}

export async function press(app: KeptApp, name = 'Save') {
  await app.user.click(button(name));
  await app.settle();
}

export async function newEntry(from?: string) {
  const app = await openEditor('/entries/new', from);
  await typeAmount(app, '10');
  await app.user.click(button('Groceries'));
  return app;
}

export async function newTransfer(from?: string) {
  const app = await openEditor('/entries/new?mode=transfer&from=chq', from);
  await typeAmount(app, '10');
  await pickTo(app);
  return app;
}

export async function pickTo({ user }: KeptApp, name = /Cash/) {
  await user.click(inEditor().getByRole('combobox', { name: 'To' }));
  await user.click(await screen.findByRole('option', { name }));
}

/** The address a Goal's amount button opens, with a Category; the amount is typed. */
export async function newGoalAmount(from?: string) {
  const app = await openEditor('/entries/new?goal=g1&category=cat-pay', from);
  await typeAmount(app, '10');
  return app;
}

/** What a person has after the steps: the open form, the new stored amounts, the unsaved count. */
export async function outcome(app: KeptApp) {
  const rows = await app.query<{ amount: number }>(
    "SELECT amount FROM entries WHERE id NOT IN ('old', 'due', 'rep', 'wage', 'mv-out', 'mv-in') ORDER BY amount",
  );
  return {
    form: queryEditor() === null ? 'closed' : amountField().value,
    stored: rows.map((row) => row.amount),
    unsaved: app.unsaved(),
    nextStart: app.unsavedAtNextStart(),
  };
}

/**
 * Another Device deletes every Account and Entry, so the kept save is refused at its next try.
 */
export const deleteAccounts = ({ meanwhile }: KeptApp) =>
  meanwhile([
    { sql: 'DELETE FROM entries' },
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        SELECT 'gone-' || id, 'accounts', id, 1, 1, 1 FROM accounts`,
    },
    { sql: 'DELETE FROM accounts' },
  ]);
