/** The seven Selection bar actions over the real app, with a database whose reads can be held. */
import type { Database, Statement } from '@/db';
import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
} from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, BudgetId, CategoryId, CivilDate, EntryId, GoalId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';

import { controlledStart } from './controlled-start';
import { ONBOARDED, renderApp } from './render-app';

const food = 'cat-food' as CategoryId;

/** Logs every Entry row that is really stored, changed or deleted, by its id. */
const LOG: Statement[] = [
  { sql: 'CREATE TABLE seen (what TEXT)' },
  ...(
    [
      ['INSERT', 'NEW'],
      ['UPDATE', 'NEW'],
      ['DELETE', 'OLD'],
    ] as const
  ).map(([event, row]) => ({
    sql: `CREATE TRIGGER see_${event} AFTER ${event} ON entries
      BEGIN INSERT INTO seen VALUES ('${event}:' || ${row}.id); END`,
  })),
];

export const changed = (event: string, ...ids: string[]) => ids.map((id) => `${event}:${id}`);

interface App {
  readonly user: ReturnType<typeof userEvent.setup>;
}

interface Action {
  readonly path: string;
  readonly button: string;
  /** Finishes the box the button opens; a direct write has none. */
  readonly box?: (app: App) => Promise<void>;
  /** The toast after two Entries. */
  readonly done: RegExp;
  /** The rows a and b, both ticked, as the log names them. A copy's new ids are not known. */
  readonly wrote: RegExp[];
}

async function pick(app: App, field: string, option: string, confirm: string) {
  const dialog = within(await screen.findByRole('dialog'));
  await app.user.click(dialog.getByRole('combobox', { name: field }));
  await app.user.click(await screen.findByRole('option', { name: option }));
  await app.user.click(dialog.getByRole('button', { name: confirm }));
}

const both = (event: string) => [new RegExp(`^${event}:a$`), new RegExp(`^${event}:b$`)];

export const ACTIONS = {
  Delete: {
    path: '/entries',
    button: 'Delete',
    done: /^Deleted 2 entries\./,
    wrote: both('DELETE'),
  },
  Category: {
    path: '/entries',
    button: 'Category',
    box: async (app) => {
      const dialog = within(await screen.findByRole('dialog'));
      await app.user.click(dialog.getByRole('button', { name: 'Housing' }));
      await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    },
    done: /changed to Housing/,
    wrote: both('UPDATE'),
  },
  Account: {
    path: '/entries',
    button: 'Account',
    box: (app) => pick(app, 'Account', 'Savings · CAD', 'Move'),
    done: /^2 moved to Savings\./,
    wrote: both('UPDATE'),
  },
  Book: {
    path: '/entries',
    button: 'Book',
    box: (app) => pick(app, 'Book', 'Acme', 'Move'),
    done: /^2 moved to Acme\./,
    wrote: both('UPDATE'),
  },
  Copy: {
    path: '/entries',
    button: 'Copy to account…',
    box: (app) => pick(app, 'Account', 'Savings · CAD', 'Copy'),
    done: /^Copied 2 to Savings\./,
    wrote: [/^INSERT:/, /^INSERT:/],
  },
  'Remove from this budget': {
    path: '/entries?budget=bud-food',
    button: 'Remove from this budget',
    done: /^Removed 2 entries from this budget\./,
    wrote: both('UPDATE'),
  },
  'Remove from this goal': {
    path: '/plan/goals/g1',
    button: 'Remove from this goal',
    done: /^Removed 2 entries from this goal\./,
    wrote: both('UPDATE'),
  },
} satisfies Record<string, Action>;

export type ActionName = keyof typeof ACTIONS;
export const NAMES = Object.keys(ACTIONS) as ActionName[];
/** "Copy to account…" is not on the bar while the ticked rows are read, so it cannot be pressed then. */
export const HELD = NAMES.filter((name) => name !== 'Copy');
export const action = (name: ActionName): Action => ACTIONS[name];

/** Rent (a) and Gym (b) get ticked, Cinema (c) never. For Copy, a and b are on a Closed Account. */
function seed(name: ActionName): Statement[] {
  const entry = (id: string, title: string, day: string) =>
    testEntry({
      id: id as EntryId,
      title,
      categoryId: food,
      accountId: (name === 'Copy' && id !== 'c' ? 'old' : 'default') as AccountId,
      // A Goal's Entry counts in no Budget.
      goalId: name === 'Remove from this goal' ? 'g1' : null,
      occurredOn: day as CivilDate,
    });
  return [
    ...ONBOARDED,
    accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings' })),
    accountStatement(testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true })),
    {
      sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
        VALUES ('biz', 'Acme', 'business', 0, 0)`,
    },
    ...categorySeed([testCategory({ id: food, name: 'Food' })]),
    budgetStatement(
      testBudget({
        id: 'bud-food' as BudgetId,
        name: 'Meals',
        startDate: '2026-12-01' as CivilDate,
        includedCategoryIds: [food],
      }),
    ),
    goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
    ...entrySeed([
      entry('a', 'Rent', '2026-12-07'),
      entry('b', 'Gym', '2026-12-06'),
      entry('c', 'Cinema', '2026-12-05'),
    ]),
  ];
}

/** Rows of the log as `seen` must list them. */
export const matching = (rows: readonly RegExp[]): unknown[] =>
  rows.map((one): unknown => expect.stringMatching(one));

/** `extra` is stored after the three Entries, before the log starts. */
export async function openBar(name: ActionName, extra: readonly Statement[] = []) {
  const { start, control } = controlledStart([...seed(name), ...extra, ...LOG]);
  const opened: Database[] = [];
  const { router } = renderApp({
    path: ACTIONS[name].path,
    start: async () => {
      const result = await start();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  /** Reads (or changes) what is stored, also while the screen's reads are held. */
  const peek = <Row extends Record<string, string | number | null>>(
    sql: string,
  ): Promise<Row[]> => {
    const client = opened[0]?.client;
    if (client === undefined) throw new Error('The app is not open yet.');
    const held = control.holdReads;
    control.holdReads = null;
    const rows = client.query<Row>(sql);
    control.holdReads = held;
    return rows;
  };
  const box = (title: string) => screen.findByRole('checkbox', { name: `Select ${title}` });
  await box('Rent');
  return {
    user,
    control,
    peek,
    box,
    settle: () => act(() => new Promise<void>((done) => setTimeout(done, 150))),
    go: (to: string) => act(() => router.navigate(to)),
    tick: async (...titles: string[]) => {
      for (const title of titles) await user.click(await box(title));
    },
    press: async (button: string) => {
      await user.click(await screen.findByRole('button', { name: button }));
    },
    seen: async () =>
      (await peek<{ what: string }>('SELECT what FROM seen ORDER BY what')).map((row) => row.what),
    /** Every matching read asked from now on waits; `release` answers, `fail` breaks them. */
    hold: (match = /./) => {
      let release = (): void => undefined;
      let fail = (): void => undefined;
      const until = new Promise<void>((done, broke) => {
        release = () => {
          control.holdReads = null;
          done();
        };
        fail = () => {
          control.failReads = /./;
          control.holdReads = null;
          broke(new Error('disk read failed'));
        };
      });
      until.catch(() => undefined);
      control.holdReads = { match, until };
      return { release, fail };
    },
  };
}

/** Rent is ticked and read; Gym's tick and the press come while reads are held. */
export async function pressDuringRead(
  name: ActionName,
  extra: readonly Statement[] = [],
  match?: RegExp,
) {
  const app = await openBar(name, extra);
  await app.tick('Rent');
  await app.settle();
  const held = app.hold(match);
  await app.tick('Gym');
  await app.press(ACTIONS[name].button);
  await app.settle();
  return { ...app, ...held };
}
