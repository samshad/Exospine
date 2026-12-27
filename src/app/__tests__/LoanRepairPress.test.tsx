/** "Remove the other Installments" on the page of a doubled Loan, and its Undo (#663). */
import { categorySeed, entrySeed, loanStatement, testCategory, UNDO_CHECK } from '@/db/testing';
import type { CategoryId, Entry, Loan } from '@/domain';
import { CAD, paid, planOf, STORED } from '@/domain/loans/__tests__/loan-fault-fixtures';
import { m } from '@/domain/loans/__tests__/loan-fixtures';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openCounted, twiceOnTheWay } from './helpers/press-once';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const REPAID = testCategory({
  id: 'repaid' as CategoryId,
  name: 'Loan payments',
  kind: 'income',
});
const REMOVE = { name: 'Remove the other Installments' };
const UNDO = { name: 'Undo' };
const MOVED = '4 Installments moved to Recently Deleted.';
const CHANGED = 'This loan changed. Nothing was removed. Look at it again.';
const UNDO_CHANGED =
  "Couldn't undo, because the loan changed. The Installments are in Recently Deleted.";
const FAILED = "Couldn't record it. Nothing was changed.";
const UNDO_FAILED = "Couldn't undo. Nothing was changed.";
const UNCHECKED = "Couldn't check if this was saved. Look at this loan before you do it again.";
/** SQL only the question sends whether the Undo is done. */
const UNDO_STATE = 'json_each(?) k CROSS JOIN delete_markers';
const ANY_TEXT = /moved to Recently Deleted|^This loan changed|^Couldn't/;

const cad = { currency: CAD };
const TWICE = STORED.doubledRespread;
const PAYMENT = entrySeed([paid('p1', cad)]);
const SIX_DAYS = ['02-15', '03-15', '04-15', '05-15', '06-15', '07-15'];
/** Two plans that both add up: the person picks one. */
const TWO_PLANS = {
  loan: STORED.doubledArchived.loan,
  rows: [
    ...STORED.doubledArchived.rows.slice(0, 5),
    ...planOf(1800439380000, SIX_DAYS, { ...cad, amount: m(20000) }),
  ],
};

/** The page of `loan` with its stored `rows`, and what is stored of them now. */
async function openLoan({ loan, rows }: { loan: Loan; rows: readonly Entry[] } = TWICE) {
  const app = await openCounted(`/plan/loans/${loan.id}`, [
    ...categorySeed([REPAID]),
    loanStatement({ ...loan, countedCategoryId: REPAID.id }),
    ...entrySeed([...rows]),
  ]);
  const button = await screen.findByRole('button', REMOVE);
  await app.settle();
  return {
    ...app,
    button,
    ids: async () =>
      (await app.query<{ id: string }>('SELECT id FROM entries ORDER BY id')).map(({ id }) => id),
    terms: () => app.query('SELECT installment_count, first_due_date FROM loans'),
    remove: async () => {
      await app.user.click(screen.getByRole('button', REMOVE));
      await app.settle();
    },
    undo: async () => {
      await app.user.click(await screen.findByRole('button', UNDO));
      await app.settle();
    },
  };
}

const findNotice = () => screen.findByRole('status', { name: /too many Installments/ });
const noticeGone = () =>
  waitFor(() => {
    expect(screen.queryByRole('status', { name: /too many Installments/ })).toBeNull();
  });
const saysOnce = async (text: string) => {
  // The three checks after a write take 1.5 s.
  expect(await screen.findAllByText(text, {}, { timeout: 4000 })).toHaveLength(1);
  expect(screen.getAllByText(ANY_TEXT)).toHaveLength(1);
};

describe('the press and its Undo', () => {
  it('A1: removes the other set and says so; the Undo brings it and the notice back', async () => {
    const app = await openLoan();
    const before = await app.ids();
    await app.remove();
    await saysOnce(MOVED);
    await noticeGone();
    expect(await app.waiting()).toBe(4);

    await app.undo();
    await findNotice();
    expect(await app.ids()).toEqual(before);
    expect(screen.queryByText(/^Couldn't/)).toBeNull();
  });

  it('A3: keeps the set that was picked, with its terms, and the Undo gives both back', async () => {
    const app = await openLoan(TWO_PLANS);
    const [before, terms] = [await app.ids(), await app.terms()];
    await app.user.click(screen.getByRole('radio', { name: /^6 Installments/ }));
    await app.remove();
    await saysOnce(MOVED);
    await noticeGone();
    expect(await app.waiting()).toBe(6);
    expect(await app.terms()).toEqual([{ installment_count: 6, first_due_date: '2027-02-15' }]);

    await app.undo();
    await findNotice();
    expect(await app.ids()).toEqual(before);
    expect(await app.terms()).toEqual(terms);
  });

  it('writes once and says it once when pressed twice', async () => {
    const app = await openLoan();
    await twiceOnTheWay(app, app.button);
    await saysOnce(MOVED);
    expect(await app.stored('BIN')).toBe(4);
    expect(await app.stored('DELETE')).toBe(4);
  });
});

describe('a press that is not written', () => {
  it('says that the Loan changed, and the notice shows it as it is now', async () => {
    const app = await openLoan();
    await app.meanwhile([...PAYMENT]);
    await app.remove();
    await saysOnce(CHANGED);
    expect(await findNotice()).toHaveTextContent(/only \D*750\.00/);
    expect(await app.stored('DELETE')).toBe(0);
    expect(screen.queryByRole('button', UNDO)).toBeNull();
  });

  it('says nothing when the Loan was mended meanwhile: the notice goes', async () => {
    const app = await openLoan();
    await app.meanwhile(
      TWICE.rows.slice(1, 5).map(({ id }) => ({
        sql: 'DELETE FROM entries WHERE id = ?',
        params: [id],
      })),
    );
    await app.remove();
    await noticeGone();
    expect(screen.queryByText(ANY_TEXT)).toBeNull();
    expect(await app.waiting()).toBe(4);
  });

  it('says that nothing was changed when it fails, and can be pressed again', async () => {
    const app = await openLoan();
    app.failNext(1, 'FROM loans');
    await app.remove();
    await saysOnce(FAILED);
    expect(await app.waiting()).toBe(8);
    await app.remove();
    await noticeGone();
    expect(await app.waiting()).toBe(4);
  });

  it('says when it could not be checked', async () => {
    const app = await openLoan();
    const land = app.hold();
    await app.remove();
    app.failNext(3, UNDO_CHECK);
    land();
    await saysOnce(UNCHECKED);
    await noticeGone();
  });
});

describe('a press that waits', () => {
  it('holds the button, and says it with an Undo only once it is written', async () => {
    const app = await openLoan();
    app.refuse();
    await app.remove();
    expect(app.button).toHaveAttribute('aria-disabled', 'true');
    await app.remove();
    expect(screen.queryByText(ANY_TEXT)).toBeNull();
    expect(await app.waiting()).toBe(8);

    await app.mend();
    await saysOnce(MOVED);
    await noticeGone();
    expect(await app.stored('BIN')).toBe(4);
    await app.undo();
    await findNotice();
    expect(await app.waiting()).toBe(8);
  });

  it('writes nothing and says so when the Loan changed before it lands', async () => {
    const app = await openLoan();
    app.refuse();
    await app.remove();
    await app.meanwhile([...PAYMENT]);
    await app.mend();
    await saysOnce(CHANGED);
    expect(await app.waiting()).toBe(8);
    expect(await findNotice()).toHaveTextContent(/only \D*750\.00/);
  });
});

it('shows the Undo of a press that waited on the page the person went to', async () => {
  const app = await openLoan();
  const before = await app.ids();
  app.refuse();
  await app.remove();
  await app.go('/entries');
  expect(screen.queryByText(ANY_TEXT)).toBeNull();
  await app.mend();
  await saysOnce(MOVED);
  expect(await app.waiting()).toBe(4);
  await app.undo();
  expect(await app.ids()).toEqual(before);
  expect(screen.queryByText(/^Couldn't/)).toBeNull();
});

it('brings the notice back when an Undo that waited lands, and says nothing', async () => {
  const app = await openLoan();
  const before = await app.ids();
  await app.remove();
  await noticeGone();
  app.refuse();
  await app.undo();
  expect(await app.waiting()).toBe(4);
  await app.mend();
  await findNotice();
  expect(await app.ids()).toEqual(before);
  expect(screen.queryByText(/^Couldn't/)).toBeNull();
});

describe('an Undo that is not written', () => {
  it('is refused when the Loan changed after the press', async () => {
    const app = await openLoan();
    await app.remove();
    await app.meanwhile([...PAYMENT]);
    await app.undo();
    expect(await screen.findAllByText(UNDO_CHANGED)).toHaveLength(1);
    expect(await app.waiting()).toBe(4);
  });

  it('is refused also when the Loan changed while the Undo waited', async () => {
    const app = await openLoan();
    await app.remove();
    app.refuse();
    await app.undo();
    expect(screen.queryByText(/^Couldn't/)).toBeNull();
    await app.meanwhile([...PAYMENT]);
    await app.mend();
    expect(await screen.findAllByText(UNDO_CHANGED)).toHaveLength(1);
    expect(await app.waiting()).toBe(4);
  });

  it('says so when it fails', async () => {
    const app = await openLoan();
    await app.remove();
    app.failNext(1, UNDO_STATE);
    await app.undo();
    expect(await screen.findAllByText(UNDO_FAILED)).toHaveLength(1);
    expect(await app.waiting()).toBe(4);
  });

  it('says when it could not be checked', async () => {
    const app = await openLoan();
    await app.remove();
    const land = app.hold();
    await app.undo();
    app.failNext(3, UNDO_STATE);
    land();
    expect(await screen.findAllByText(UNCHECKED, {}, { timeout: 4000 })).toHaveLength(1);
  });
});

describe('the picked set of a press', () => {
  const pick = (name: RegExp) => screen.getByRole('radio', { name });
  const [SIX, OTHER] = [/^6 Installments/, /^(?!6 Installments)/];
  /** A row of the picked set is edited; both sets can still stay. */
  const EDITED = {
    sql: "UPDATE entries SET title = 'Last one', updated_at = updated_at + 1 WHERE id = ?",
    params: [TWO_PLANS.rows[10]?.id ?? ''],
  };

  it('cannot be changed while the save waits, and stays the one that is kept', async () => {
    const app = await openLoan(TWO_PLANS);
    await app.user.click(pick(SIX));
    app.refuse();
    await app.remove();
    await app.user.click(pick(OTHER));
    expect(pick(SIX)).toBeChecked();
    expect(pick(OTHER)).toBeDisabled();

    await app.mend();
    await noticeGone();
    expect(await app.terms()).toEqual([{ installment_count: 6, first_due_date: '2027-02-15' }]);
  });

  it('can be changed again when the save failed', async () => {
    const app = await openLoan(TWO_PLANS);
    await app.user.click(pick(SIX));
    app.failNext(1, 'FROM loans');
    await app.remove();
    await saysOnce(FAILED);
    expect(pick(SIX)).toBeChecked();
    await app.user.click(pick(OTHER));
    expect(pick(OTHER)).toBeChecked();
  });

  it('can be changed again when nothing was written and it could not be checked', async () => {
    const app = await openLoan(TWO_PLANS);
    await app.user.click(pick(SIX));
    const land = app.hold();
    await app.remove();
    expect(pick(OTHER)).toBeDisabled();
    await app.meanwhile([EDITED]);
    app.failNext(3, UNDO_CHECK);
    land();
    await saysOnce(UNCHECKED);
    expect(await app.stored('DELETE')).toBe(0);
    await app.user.click(pick(OTHER));
    expect(pick(OTHER)).toBeChecked();
  });

  it('is open again when the Loan changed, and the button keeps the focus', async () => {
    const app = await openLoan(TWO_PLANS);
    await app.user.click(pick(SIX));
    await app.meanwhile([EDITED]);
    await app.remove();
    await saysOnce(CHANGED);
    expect(pick(SIX)).not.toBeChecked();
    // A browser takes the focus off a button that is really `disabled`; the test page does not.
    expect(app.button).toBeEnabled();
    expect(app.button).toHaveAttribute('aria-disabled', 'true');
    expect(app.button).toHaveFocus();
    await app.remove();
    expect(await app.stored('DELETE')).toBe(0);

    await app.user.click(pick(SIX));
    await app.remove();
    await noticeGone();
    expect(await app.waiting()).toBe(6);
  });
});

it('gives the focus to the next control when the notice goes, and keeps it there after the Undo', async () => {
  const app = await openLoan();
  await app.remove();
  await noticeGone();
  const next = document.activeElement;
  expect(screen.getByRole('main')).toContainElement(next as HTMLElement);
  expect(next).toHaveTextContent(/^Balance Left/);
  await app.undo();
  await findNotice();
  await waitFor(() => {
    expect(next).toHaveFocus();
  });
});
