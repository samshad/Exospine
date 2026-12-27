/** The tab hands over while the check of a kept Account or Goal save has no answer (#700). */
import { heldRows } from '@/components/domain/held-rows';
import { accountStatement, testAccount } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { CORRECTION_UNCHECKED_TEXT } from '@/shared/lib/correction-text';
import { PAGE_UNCHECKED_TEXT } from '@/shared/lib/unchecked-text';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectKept, openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

const ACCOUNT = {
  what: 'Account',
  id: 'trip',
  list: '/accounts',
  title: 'Edit account',
  label: 'Name',
  seed: accountStatement(testAccount({ id: 'trip' as AccountId, name: 'Trip' })),
  check: 'FROM accounts ORDER BY',
  row: "SELECT name FROM accounts WHERE id = 'trip'",
  unchecked: CORRECTION_UNCHECKED_TEXT,
};
const GOAL = {
  what: 'Goal',
  id: 'goal-1',
  list: '/plan/goals',
  title: 'Edit goal',
  label: 'Goal name',
  seed: goalStatement(testGoal()),
  check: 'FROM goals WHERE id = ?',
  row: "SELECT name FROM goals WHERE id = 'goal-1'",
  unchecked: PAGE_UNCHECKED_TEXT,
};

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

/** The row renamed to "Travel" and saved while storage refuses; the form left when `left`. */
async function keptRename({ id, list, title, label, seed }: typeof ACCOUNT, left: boolean) {
  const app = await openKeptApp(list, [seed]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go(`${list}/${id}/edit`);
  const form = within(await screen.findByRole('dialog', { name: title }));
  const name = await form.findByLabelText(label);
  await app.user.clear(name);
  await app.user.type(name, 'Travel');
  app.refuse();
  await app.user.click(form.getByRole('button', { name: 'Save' }));
  await app.settle();
  await expectKept(title, 'Save');
  if (left) {
    await app.user.click(form.getByRole('button', { name: 'Cancel' }));
    await app.settle();
    expect(screen.queryByRole('dialog', { name: title })).toBeNull();
  }
  return app;
}

describe.each([ACCOUNT, GOAL])('a kept $what save whose check has no answer', (row) => {
  it.each([
    ['before the third try, with the form open', false, 0],
    ['before the third try, after Cancel', true, 0],
    ['after the third try, with the form open', false, 1800],
    ['after the third try, after Cancel', true, 1800],
  ])('stops waiting and says so once at a handover %s', async (_at, left, ms) => {
    const app = await keptRename(row, left);
    app.failNext(Infinity, row.check);
    await app.mend();
    await wait(ms);
    const early = ms === 0;
    expect(screen.queryAllByText(row.unchecked)).toHaveLength(early ? 0 : 1);
    expect(heldRows.holdsAny([row.id])).toBe(early);

    await app.finish();
    await app.settle();
    expect(screen.queryAllByText(row.unchecked)).toHaveLength(1);
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();
    expect(heldRows.holdsAny([row.id])).toBe(false);
    expect(screen.queryByRole('dialog', { name: row.title })).toBeNull();
    expect(await app.query(row.row)).toEqual([{ name: 'Travel' }]);
  });
});
