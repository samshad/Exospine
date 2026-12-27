/** Pay now again on a row whose own Pay now is kept: it is paid once, and nothing is lost (#700). */
import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const DUE = '2026-12-10' as CivilDate;
const bill = (over: Parameters<typeof testEntry>[0] = {}) =>
  entrySeed([
    testEntry({
      id: 'a' as EntryId,
      title: 'Phone',
      amount: 900 as MinorUnits,
      status: 'scheduled',
      scheduleKind: 'upcoming',
      occurredOn: DUE,
      dueOn: DUE,
      ...over,
    }),
  ]);
const ONCE = bill();
const MONTHLY = bill({
  scheduleKind: 'repeating',
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesId: 's1',
  seriesOn: DUE,
});

type Row = readonly [amount: number, status: string, occurredOn: string];
const PAID: Row = [900, 'posted', '2026-12-12'];
const INSTALLMENTS: readonly Row[] = [
  [25000, 'posted', '2026-12-12'],
  [25000, 'scheduled', '2027-01-05'],
  [25000, 'scheduled', '2027-02-05'],
  [25000, 'scheduled', '2027-03-05'],
];
const ROWS = [
  ['an Entry', ONCE, /Phone/, [PAID]],
  ['a repeating Entry', MONTHLY, /Phone/, [PAID, [900, 'scheduled', '2027-01-10']]],
  ['an Installment', installmentLoanSeed(), /Car loan/, INSTALLMENTS],
] as const;

// An Installment while storage still refuses is in InstallmentPaidOnce.test.tsx.
const CASES = ROWS.flatMap(([name, seed, title, paid]) =>
  (['still refuses', 'works, before the retry'] as const)
    .filter((storage) => name !== 'an Installment' || storage !== 'still refuses')
    .map((storage) => [name, storage, seed, title, paid] as const),
);

it.each(CASES)('%s, pressed again while storage %s', async (_name, storage, seed, title, paid) => {
  const app = await openKeptApp('/entries/scheduled', seed);
  opened = app;
  const press = async () => {
    const row = (await screen.findAllByRole('button', { name: title }))[0]?.closest('li');
    if (!row) throw new Error('no row');
    await app.user.click(within(row).getByRole('button', { name: 'Pay now' }));
    await app.settle();
  };
  const stored = async () => {
    const rows = await app.query<{ amount: number; status: string; occurred_on: string }>(
      `SELECT amount, status, occurred_on FROM entries WHERE kind <> 'loan-principal'
        ORDER BY occurred_on`,
    );
    return rows.map((row) => [row.amount, row.status, row.occurred_on]);
  };
  await screen.findAllByRole('button', { name: title });
  const before = await stored();

  app.refuse();
  await press();
  expect(app.unsaved()).toBe(1);
  if (storage === 'still refuses') {
    await press();
    expect(await stored()).toEqual(before);
    await app.mend();
  } else {
    app.work();
    await press();
  }
  expect(app.unsaved()).toBe(0);
  expect(await stored()).toEqual(paid);

  await app.retry();
  expect(await stored()).toEqual(paid);
});
