/**
 * Restore with the plan of an archived Loan that still holds waiting Installments, as an edit
 * stored them before #671: the new set replaces them, as Respread does (#663).
 */
import type { Statement } from '@/db';
import { pressAt } from '@/test/press-at';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { archived, FLEXIBLE, openArchived } from './helpers/archived-loan-edit';
import { installmentLoanSeed } from './helpers/installment-seed';
import { loanSet, paid } from './helpers/loan-edit-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const FOUR = [25000, 25000, 25000, 25000];
const RESTORED = { waits: FOUR, archived: 0, remembered: null };
const OLD = ['i2', 'i3', 'i4', 'i5'];

/** The Loan `l1` of 1,000.00, archived with 4 remembered while the four rows `i2` to `i5` wait. */
const holding = (set = ''): Statement[] => [
  ...installmentLoanSeed(),
  {
    sql: `UPDATE loans SET is_archived = 1, is_pinned = 0, archived_installment_count = 4${set}
      WHERE id = 'l1'`,
  },
];

async function open(seed: readonly Statement[]) {
  const app = await openArchived(seed);
  const ids = async (sql: string) => (await app.query<{ id: string }>(sql)).map((row) => row.id);
  const answer = async () => {
    await app.go('/plan/loans/l1');
    await app.user.click(await screen.findByRole('button', { name: 'Restore' }));
    await app.settle();
    const ask = within(await screen.findByRole('dialog', { name: 'Turn the plan back on?' }));
    return ask.getByRole('button', { name: 'Turn plan back on' });
  };
  return {
    ...app,
    answer,
    /** Presses Restore with the plan, whatever becomes of it. */
    press: async () => {
      await app.user.click(await answer());
      await app.settle();
    },
    waitingIds: () => ids("SELECT id FROM entries WHERE status = 'scheduled' ORDER BY id"),
    /** The removed rows, by their Delete Markers. */
    marked: () => ids('SELECT row_id AS id FROM delete_markers ORDER BY row_id'),
    posted: () => app.query("SELECT * FROM entries WHERE status = 'posted' ORDER BY id"),
    failures: () => app.said().filter((text) => text.startsWith('Couldn')),
  };
}

type App = Awaited<ReturnType<typeof open>>;

/** One new set of four, and each old row gone with its Delete Marker. */
async function expectReplaced(app: App) {
  expect(await app.stored()).toMatchObject(RESTORED);
  expect(await app.marked()).toEqual(OLD);
  expect(await app.waitingIds()).not.toEqual(expect.arrayContaining(['i2']));
  expect(app.failures()).toEqual([]);
  expect(app.unsaved()).toBe(0);
}

describe('Restore with the plan, while Installments still wait', () => {
  it('leaves one set that adds up to what is left, and touches no Posted row', async () => {
    const app = await open([...holding(), ...paid(20000)]);
    const before = await app.posted();
    expect(before).toHaveLength(2);
    await app.press();
    expect(await app.stored()).toMatchObject({
      waits: [20000, 20000, 20000, 20000],
      archived: 0,
      remembered: null,
    });
    expect(await app.marked()).toEqual(OLD);
    expect(
      await app.query('SELECT DISTINCT id LIKE ? AS plan FROM delete_markers', [
        'loan-plan:%:entries:i%',
      ]),
    ).toEqual([{ plan: 1 }]);
    expect(await app.posted()).toEqual(before);
  });

  it('pressed twice while the first write is on its way: one set', async () => {
    const app = await open(holding());
    const button = await app.answer();
    const land = app.hold();
    await act(async () => {
      pressAt(button, 300, 300);
      for (let turn = 0; turn < 3; turn += 1) await Promise.resolve();
      pressAt(button, 300, 300);
    });
    await app.settle();
    land();
    await app.settle();
    await expectReplaced(app);
    expect(app.said()).toEqual(['Unarchived "Car loan"']);
  });

  it('the save waits and lands late: one set', async () => {
    const app = await open(holding());
    app.refuse();
    await app.press();
    expect(await app.waitingIds()).toEqual(OLD);
    expect(await app.marked()).toEqual([]);
    await app.mend();
    await expectReplaced(app);
  });

  it('a payment landed first: planned again on what is left', async () => {
    const app = await open(holding());
    app.refuse();
    await app.press();
    await app.meanwhile(paid(20000));
    await app.mend();
    expect(await app.stored()).toMatchObject({
      waits: [20000, 20000, 20000, 20000],
      archived: 0,
    });
    expect(await app.marked()).toEqual(OLD);
    expect(app.failures()).toEqual([]);
  });

  it('an edit of the Loan landed first: planned again with the new count', async () => {
    const app = await open(holding());
    app.refuse();
    await app.press();
    await app.meanwhile([loanSet('archived_installment_count = 5')]);
    await app.mend();
    expect(await app.stored()).toMatchObject({
      waits: [20000, 20000, 20000, 20000, 20000],
      archived: 0,
    });
    expect(await app.marked()).toEqual(OLD);
    expect(app.failures()).toEqual([]);
  });

  it('a waiting row changed between the read and the write: held back, then planned again', async () => {
    const app = await open(holding());
    app.changeBefore({
      sql: "UPDATE entries SET amount = 10000, updated_at = updated_at + 1 WHERE id = 'i2' AND amount = 25000",
    });
    await app.press();
    await expectReplaced(app);
  });

  it('a waiting row was paid between the read and the write: it stays, the rest is planned again', async () => {
    const app = await open(holding());
    app.changeBefore({
      sql: `UPDATE entries SET status = 'posted', updated_at = updated_at + 1
        WHERE id = 'i2' AND status = 'scheduled'`,
    });
    await app.press();
    expect(await app.stored()).toMatchObject({
      waits: [18750, 18750, 18750, 18750],
      archived: 0,
    });
    expect(await app.marked()).toEqual(['i3', 'i4', 'i5']);
    expect(await app.query("SELECT status, amount FROM entries WHERE id = 'i2'")).toEqual([
      { status: 'posted', amount: 25000 },
    ]);
    expect(app.failures()).toEqual([]);
  });

  it('leaves the rows of another Loan as they are', async () => {
    const app = await open([...holding(), ...installmentLoanSeed('l2', undefined, 'o')]);
    const others = () => app.query("SELECT * FROM entries WHERE loan_id = 'l2' ORDER BY id");
    const before = await others();
    expect(before).toHaveLength(5);
    await app.press();
    await expectReplaced(app);
    expect(await others()).toEqual(before);
  });

  it('the Loan changes before every try: told as failed, and no row is removed or added', async () => {
    const app = await open(holding());
    app.changeBefore(loanSet('sort_order = sort_order + 1'));
    await app.press();
    expect(await app.stored()).toMatchObject({ waits: FOUR, archived: 1, remembered: 4 });
    expect(await app.waitingIds()).toEqual(OLD);
    expect(await app.marked()).toEqual([]);
    expect(app.failures()).toHaveLength(1);
  });

  it('the answer was lost: the new set is written once', async () => {
    const app = await open(holding());
    app.loseAnswer();
    await app.press();
    const landed = await app.waitingIds();
    await app.mend();
    await expectReplaced(app);
    expect(await app.waitingIds()).toEqual(landed);
  });
});

describe('Restore that replaces nothing', () => {
  it('with no row waiting: one set, and no Delete Marker', async () => {
    const app = await open(archived(4));
    await app.press();
    expect(await app.stored()).toMatchObject(RESTORED);
    expect(await app.marked()).toEqual([]);
  });

  it('without the plan: Flexible, and the rows that wait stay as they are', async () => {
    const app = await open(holding());
    const rows = () => app.query('SELECT * FROM entries ORDER BY id');
    const before = await rows();
    expect(await app.restore('Restore without plan')).toBe(true);
    expect(await app.stored()).toMatchObject({ total: null, archived: 0, remembered: null });
    expect(await rows()).toEqual(before);
    expect(await app.marked()).toEqual([]);
  });

  it('a Flexible Loan keeps its scheduled payments', async () => {
    const app = await open([
      ...holding(FLEXIBLE),
      { sql: "UPDATE loans SET archived_installment_count = NULL WHERE id = 'l1'" },
    ]);
    const rows = () => app.query('SELECT * FROM entries ORDER BY id');
    const before = await rows();
    expect(await app.restore()).toBe(false);
    expect(await app.stored()).toMatchObject({ waits: FOUR, archived: 0 });
    expect(await rows()).toEqual(before);
  });
});
