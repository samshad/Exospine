/** The Undo of an Account close leaves out only a Transfer whose two sides do not match (#700). */
import { createEntryStatement } from '@/db/repositories/entries-repository';
import { accountStatement, testAccount, testTransferHalf } from '@/db/testing';
import type { AccountId, CivilDate, Entry, EntryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { openKeptApp } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['Date', 'setTimeout', 'clearTimeout'],
  });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const OPEN = 'Chequing is open again.';
const ONE = `${OPEN} 1 transfer stayed in Recently Deleted because its two sides do not match.`;
const TWO = `${OPEN} 2 transfers stayed in Recently Deleted because their two sides do not match.`;
const BOTH = `${OPEN} 4 installments and 1 transfer stayed in Recently Deleted because they no longer fit.`;

/** One half of a Transfer between Chequing (out) and Savings (in), waiting unless `over` says. */
const half = (group: string, side: 'out' | 'in', over: Partial<Entry> = {}) =>
  testTransferHalf({
    id: `${group}-${side}` as EntryId,
    transferGroup: group,
    accountId: (side === 'out' ? 'chq' : 'sav') as AccountId,
    direction: side === 'out' ? 'outflow' : 'inflow',
    status: 'scheduled',
    occurredOn: '2026-12-20' as CivilDate,
    ...over,
  });
const pair = (group: string, over: Partial<Entry> = {}) => [
  half(group, 'out', over),
  half(group, 'in', over),
];
/** The inflow of a saved pair no longer has the outflow's amount. */
const wrong = (group: string) => ({
  sql: 'UPDATE entries SET amount = 999 WHERE id = ?',
  params: [`${group}-in`],
});

interface Case {
  readonly halves: readonly Entry[];
  /** Groups saved wrong before the close. */
  readonly broken?: readonly string[];
  /** How many of the dialog's items are stopped; the rest move. */
  readonly stops: number;
  readonly loan?: boolean;
}

async function closed({ halves, broken = [], stops, loan = false }: Case) {
  const app = await openKeptApp('/accounts/chq', [
    accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
    accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings' })),
    ...(loan
      ? [
          ...installmentLoanSeed(),
          { sql: "UPDATE loans SET account_id = 'chq'" },
          { sql: "UPDATE entries SET account_id = 'chq' WHERE status = 'scheduled'" },
        ]
      : []),
    ...halves.map(createEntryStatement),
  ]);
  const open = await screen.findByRole('button', { name: 'Close' });
  if (broken.length > 0) await app.meanwhile(broken.map(wrong), { unchecked: true });
  await app.user.click(open);
  const dialog = within(await screen.findByRole('dialog', { name: 'Close "Chequing"?' }));
  for (const pick of dialog.getAllByRole('combobox').slice(0, stops)) {
    await app.user.click(pick);
    await app.user.click(await screen.findByRole('option', { name: 'Stop' }));
  }
  await app.user.click(dialog.getByRole('button', { name: 'Close' }));
  await screen.findByText('Closed Chequing.');
  const column = async (sql: string) =>
    (await app.query<{ v: string }>(sql)).map(({ v }) => v).join();
  return {
    ...app,
    isClosed: () => column("SELECT is_closed AS v FROM accounts WHERE id = 'chq'"),
    /** The Transfer halves that are live. */
    live: () =>
      column(
        'SELECT id AS v FROM entries WHERE transfer_group IS NOT NULL ORDER BY transfer_group, id',
      ),
    binned: async () =>
      (await app.query("SELECT 1 FROM recently_deleted WHERE item_type = 'transfer'")).length,
    pressUndo: async () => {
      await app.user.click(screen.getByRole('button', { name: 'Undo' }));
      await app.settle();
    },
  };
}

describe('Undo of closing an Account that stopped Transfers', () => {
  it('puts a waiting half back beside its paid one', async () => {
    // A close cannot stop one half of a live pair, so the paid one joins after it.
    const app = await closed({ halves: [half('t1', 'out')], stops: 1 });
    await app.meanwhile([createEntryStatement(half('t1', 'in', { status: 'posted' }))]);
    await app.pressUndo();
    expect(await app.live()).toBe('t1-in,t1-out');
    expect(await app.binned()).toBe(0);
    expect(await app.isClosed()).toBe('0');
    expect(screen.queryByText(/is open again/)).toBeNull();
  });

  it('keeps only the stopped pair that does not match, and says so', async () => {
    const app = await closed({
      halves: [...pair('t1'), ...pair('t2')],
      broken: ['t2'],
      stops: 2,
    });
    await app.pressUndo();
    expect(await screen.findByText(ONE)).toBeVisible();
    expect(await app.live()).toBe('t1-in,t1-out');
    expect(await app.binned()).toBe(1);
    expect(await app.isClosed()).toBe('0');
  });

  it('counts two that do not match', async () => {
    const app = await closed({
      halves: [...pair('t1'), ...pair('t2')],
      broken: ['t1', 't2'],
      stops: 2,
    });
    await app.pressUndo();
    expect(await screen.findByText(TWO)).toBeVisible();
    expect(await app.live()).toBe('');
    expect(await app.binned()).toBe(2);
    expect(await app.isClosed()).toBe('0');
  });

  it('names installments and transfers together', async () => {
    const app = await closed({ halves: pair('t1'), broken: ['t1'], stops: 5, loan: true });
    await app.meanwhile([
      { sql: `UPDATE loans SET is_archived = 1, updated_at = ${String(Date.now() + 1)}` },
    ]);
    await app.pressUndo();
    expect(await screen.findByText(BOTH)).toBeVisible();
    expect(await app.isClosed()).toBe('0');
  });

  it('keeps a half whose wrong other half joined while the Undo was offered', async () => {
    const app = await closed({ halves: [half('t1', 'out'), ...pair('t2')], stops: 2 });
    await app.meanwhile([createEntryStatement(half('t1', 'in', { amount: 999 as MinorUnits }))]);
    await app.pressUndo();
    expect(await screen.findByText(ONE)).toBeVisible();
    expect(await app.live()).toBe('t1-in,t2-in,t2-out');
    expect(await app.binned()).toBe(1);
    expect(await app.isClosed()).toBe('0');
  });

  it('moves the moved rows back and leaves the item that stays as it was', async () => {
    const moved = testTransferHalf({
      id: 'bill' as EntryId,
      kind: 'standard',
      transferGroup: null,
      accountId: 'chq' as AccountId,
      status: 'scheduled',
      occurredOn: '2026-12-28' as CivilDate,
    });
    const app = await closed({ halves: [...pair('t1'), moved], broken: ['t1'], stops: 1 });
    const item = () => app.query('SELECT * FROM recently_deleted');
    const before = await item();
    await app.pressUndo();
    expect(await screen.findByText(ONE)).toBeVisible();
    expect(await app.query("SELECT account_id AS a FROM entries WHERE id = 'bill'")).toEqual([
      { a: 'chq' },
    ]);
    expect(await app.live()).toBe('');
    expect(await item()).toEqual(before);
  });

  it('writes nothing when a half arrives between the check and the write', async () => {
    const app = await closed({ halves: [half('t1', 'out'), ...pair('t2')], stops: 2 });
    app.changeBefore(createEntryStatement(half('t1', 'in', { amount: 999 as MinorUnits })));
    await app.pressUndo();
    expect(await screen.findByText("Couldn't undo. Chequing stays closed.")).toBeVisible();
    expect(await app.live()).toBe('t1-in');
    expect(await app.binned()).toBe(2);
    expect(await app.isClosed()).toBe('1');
  });

  it('counts what stayed once an Undo that waited is saved', async () => {
    const app = await closed({ halves: pair('t1'), broken: ['t1'], stops: 1 });
    app.refuse();
    await app.pressUndo();
    expect(screen.queryByText(/is open again/)).toBeNull();
    await app.mend();
    expect(await screen.findByText(ONE)).toBeVisible();
    expect(await app.binned()).toBe(1);
    expect(await app.isClosed()).toBe('0');
  });
});
