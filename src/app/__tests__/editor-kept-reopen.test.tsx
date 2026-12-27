import { resolvedText } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import {
  amountField,
  button,
  inEditor,
  type KeptApp,
  openEditor,
  press,
  queryEditor,
  typeAmount,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** Presses rest for a moment after a dialog changed by itself. */
const rest = () => new Promise((done) => setTimeout(done, 600));

/** Opens `id`, does `act` while storage is down, cancels, and opens the same Entry again. */
async function reopenAfter(id: string, act: (app: KeptApp) => Promise<unknown>) {
  const app = await openEditor(`/entries/${id}`, '/entries');
  opened = app;
  app.refuse();
  await act(app);
  await app.user.click(button('Cancel'));
  await app.settle();
  await rest();
  await app.go(`/entries/${id}`);
  await screen.findByRole('dialog', { name: /entry$/ });
  await app.settle();
  return app;
}

const saveTwenty = async (app: KeptApp) => {
  await typeAmount(app, '20');
  await press(app);
};

function expectLocked(names: readonly string[]) {
  expect(amountField()).toBeDisabled();
  for (const name of names) expect(button(name)).toBeDisabled();
  expect(button('Cancel')).toBeEnabled();
  expect(inEditor().getByText(KEPT_LINE)).toBeVisible();
}

describe.each([
  ['Entry', 'old', ['Save', 'Duplicate', 'Delete'], ['old']],
  ['Transfer', 'mv-out', ['Save', 'Duplicate', 'Delete', 'Mark paid', 'Skip'], ['mv-in', 'mv-out']],
])('An %s opened again while its save is kept', (_name, id, off, rows) => {
  const amounts = (app: KeptApp) =>
    app.query(
      `SELECT amount FROM entries WHERE id IN (${rows.map((row) => `'${row}'`).join()}) ORDER BY id`,
    );

  it('is locked, then stays open with the stored values and one toast', async () => {
    const app = await reopenAfter(id, saveTwenty);
    expectLocked(off);
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();
    await app.mend();
    await app.retry();
    expect(await amounts(app)).toEqual(rows.map(() => ({ amount: 2000 })));
    expect(amountField()).toBeEnabled();
    expect(amountField()).toHaveValue('20.00');
    for (const name of off) expect(button(name)).toBeEnabled();
    expect(inEditor().queryByText(KEPT_LINE)).toBeNull();
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  });

  it('asks nothing when it is left, and the save goes on', async () => {
    const app = await reopenAfter(id, saveTwenty);
    await app.user.click(button('Cancel'));
    await app.settle();
    expect(queryEditor()).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
    await app.mend();
    expect(await amounts(app)).toEqual(rows.map(() => ({ amount: 2000 })));
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  });
});

it('The other half of a Transfer is locked too', async () => {
  const app = await reopenAfter('mv-out', saveTwenty);
  await app.user.click(button('Cancel'));
  await app.settle();
  await rest();
  await app.go('/entries/mv-in');
  await screen.findByRole('dialog', { name: /entry$/ });
  await app.settle();
  expectLocked(['Save']);
});

it('A second change waits for the first: both are stored', async () => {
  const app = await reopenAfter('old', saveTwenty);
  const other = () =>
    inEditor()
      .getAllByRole('button')
      .find((one) => one.closest('[data-field="category"]') && one.textContent !== 'Groceries');
  const pick = other();
  if (pick === undefined) throw new Error('No other Category.');
  await app.user.click(pick);
  await app.user.click(button('Save'));
  await app.settle();
  expect(screen.queryByText(SAVED_TEXT)).toBeNull();

  await app.mend();
  await rest();
  const [before] = await app.query<{ category_id: string }>(
    "SELECT category_id FROM entries WHERE id = 'old'",
  );
  const again = other();
  if (again === undefined) throw new Error('No other Category.');
  await app.user.click(again);
  await press(app);
  const [row] = await app.query<{ category_id: string; amount: number }>(
    "SELECT category_id, amount FROM entries WHERE id = 'old'",
  );
  expect(row?.amount).toBe(2000);
  expect(row?.category_id).not.toBe(before?.category_id);
  expect(app.unsaved()).toBe(0);
});

it.each([
  ['Mark paid', 'pay', 'rep', 'outflow'],
  ['Receive', 'pay', 'wage', 'inflow'],
  ['Skip', 'skip', 'rep', 'outflow'],
  ['Mark paid', 'pay', 'mv-out', 'outflow'],
] as const)(
  '%s kept (%s, %s), then opened again: locked, and said once when it lands',
  async (name, action, id, direction) => {
    const app = await reopenAfter(id, (one) => press(one, name));
    expectLocked([name, 'Save']);
    expect(screen.queryByText(resolvedText(action, direction))).toBeNull();
    await app.mend();
    await app.retry();
    expect(screen.getAllByText(resolvedText(action, direction))).toHaveLength(1);
    expect(await app.query(`SELECT status FROM entries WHERE id = '${id}'`)).toEqual([
      { status: action === 'pay' ? 'posted' : 'skipped' },
    ]);
    expect(queryEditor()).not.toBeNull();
    expect(app.unsaved()).toBe(0);
  },
);

it('An editor whose Entry was gone before, with no wait: stays and says so', async () => {
  const app = await openEditor('/entries/old', '/entries');
  opened = app;
  await app.go('/entries/not-there');
  expect(await screen.findByText('Could not open the entry. Try again.')).toBeVisible();
});
