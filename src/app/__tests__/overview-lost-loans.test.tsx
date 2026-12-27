/** The notice on Overview for Installments whose Loan does not exist (#663). */
import type { Statement } from '@/db';
import { entrySeed, loanStatement, UNDO_CHECK } from '@/db/testing';
import type { Entry } from '@/domain';
import { CAD, FOUR, planOf, STORED } from '@/domain/loans/__tests__/loan-fault-fixtures';
import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { waitingDue } from './helpers/overview-seed';
import { openCounted, twiceOnTheWay } from './helpers/press-once';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

const GONE = "4 Installments belong to a loan that no longer exists. They can't be paid.";
const BINNED =
  "3 Installments belong to a loan in Recently Deleted. They can't be paid. If you want the loan back, move these first, then restore the loan.";
const MOVE = { name: 'Move to Recently Deleted' };
const CONFIRM_4 = 'Move 4 Installments to Recently Deleted?';
const CONFIRM_3 = 'Move 3 Installments to Recently Deleted?';
const FAILED = "Couldn't record it. Nothing was changed.";
const UNCHECKED = "Couldn't check if this was saved. Look at this page before you do it again.";
const ANY_TOAST = /moved to Recently Deleted\.|^Couldn't/;
const DUE_BILL = entrySeed([waitingDue('bill', 'Today bill', '2026-12-12')]);

const rowsOf = (loan: string, dates: readonly string[]): Entry[] =>
  planOf(2, dates, { currency: CAD }).map((row) => ({
    ...row,
    id: `${loan}-${row.id}` as Entry['id'],
    loanId: loan,
  }));
const gone = (count = 4) => entrySeed(rowsOf('gone', FOUR.slice(0, count)));
const binned = (count = 3): Statement[] => [
  ...entrySeed(rowsOf('binned', FOUR.slice(0, count))),
  {
    sql: `INSERT INTO recently_deleted (id, group_id, item_type, item_id, title, rows_json, deleted_at, created_at, updated_at)
      VALUES ('b', 'g', 'loan', 'binned', 'Loan', '{}', 1, 1, 1)`,
  },
];
/** The Loan `gone` is stored again. */
const BACK = loanStatement({
  ...STORED.doubledRespread.loan,
  id: 'gone' as typeof STORED.doubledRespread.loan.id,
});

async function open(...seed: Statement[]) {
  const app = await openCounted('/overview', [...seed, ...DUE_BILL]);
  await screen.findByRole('region', { name: 'Due now' });
  await app.settle();
  const ask = async (text: string) => {
    await app.user.click(within(notice(text)).getByRole('button', MOVE));
    return screen.findByRole('dialog');
  };
  const confirm = async () => {
    await app.user.click(within(screen.getByRole('dialog')).getByRole('button', MOVE));
    await app.settle();
  };
  return {
    ...app,
    ask,
    confirm,
    move: async (text: string) => {
      await ask(text);
      await confirm();
    },
    left: async () =>
      (
        await app.query<{ loan_id: string }>(
          'SELECT loan_id FROM entries WHERE loan_id IS NOT NULL ORDER BY id',
        )
      ).map((row) => row.loan_id),
  };
}

/** The person comes back to this tab, so what is shown is read again. */
const comeBack = async (app: { settle: () => Promise<void> }) => {
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  await app.settle();
};
const notice = (text: string) => screen.getByRole('status', { name: text });
const isGone = (text: string) =>
  waitFor(() => {
    expect(screen.queryByRole('status', { name: text })).toBeNull();
  });
const times = (count: number, loan: string) => Array.from({ length: count }, () => loan);
const saysOnce = async (text: string) => {
  // The three checks after a write take 1.5 s.
  expect(await screen.findAllByText(text, {}, { timeout: 4000 })).toHaveLength(1);
  expect(screen.getAllByText(ANY_TOAST)).toHaveLength(1);
};

describe('what it says', () => {
  it('names the Installments of a Loan that is gone, above the due list', async () => {
    await open(...gone());
    const due = screen.getByRole('region', { name: 'Due now' });
    expect(
      notice(GONE).compareDocumentPosition(due) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getAllByRole('button', MOVE)).toHaveLength(1);
  });

  it('names those of a Loan in Recently Deleted', async () => {
    await open(...binned());
    expect(notice(BINNED)).toBeVisible();
    expect(screen.getAllByRole('button', MOVE)).toHaveLength(1);
  });

  it('shows both, one below the other, each with its own number', async () => {
    await open(...gone(), ...binned());
    expect(
      notice(GONE).compareDocumentPosition(notice(BINNED)) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('says with each button which Installments it moves', async () => {
    await open(...gone(), ...binned());
    for (const text of [GONE, BINNED]) {
      expect(within(notice(text)).getByRole('button', MOVE)).toHaveAccessibleDescription(text);
    }
  });

  it('shows nothing after a failed read', async () => {
    const app = await open(...gone());
    app.failNext(1, 'AS in_bin');
    await comeBack(app);
    await isGone(GONE);
    await comeBack(app);
    expect(notice(GONE)).toBeVisible();
  });

  it('speaks of one Installment', async () => {
    const app = await open(...gone(1), ...binned(1));
    const one = "1 Installment belongs to a loan that no longer exists. It can't be paid.";
    expect(
      notice(
        "1 Installment belongs to a loan in Recently Deleted. It can't be paid. If you want the loan back, move it first, then restore the loan.",
      ),
    ).toBeVisible();
    expect(await app.ask(one)).toHaveAccessibleName('Move 1 Installment to Recently Deleted?');
    await app.confirm();
    await saysOnce('1 Installment moved to Recently Deleted.');
  });

  it('is not there when every Loan is stored right', async () => {
    const { loan, rows } = STORED.doubledRespread;
    await open(loanStatement(loan), ...entrySeed(rows.slice(0, 1)));
    expect(screen.queryByRole('button', MOVE)).toBeNull();
    expect(screen.queryByText(/belongs? to a loan/)).toBeNull();
  });
});

describe('the press', () => {
  it.each([
    [GONE, CONFIRM_4, '4 Installments moved to Recently Deleted.', BINNED, times(3, 'binned')],
    [BINNED, CONFIRM_3, '3 Installments moved to Recently Deleted.', GONE, times(4, 'gone')],
  ])('moves only the rows of its own notice: %s', async (text, title, moved, other, left) => {
    const app = await open(...gone(), ...binned());
    const dialog = await app.ask(text);
    expect(dialog).toHaveAccessibleName(title);
    expect(dialog).toHaveAccessibleDescription("You can't undo this from here.");
    await app.confirm();
    await saysOnce(moved);
    await isGone(text);
    expect(notice(other)).toBeVisible();
    expect(await app.left()).toEqual(left);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('writes nothing when it is cancelled, and gives the focus back', async () => {
    const app = await open(...gone());
    const dialog = await app.ask(GONE);
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await app.settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', MOVE)).toHaveFocus();
    expect(await app.stored('DELETE')).toBe(0);
  });

  it('writes once when it is pressed twice', async () => {
    const app = await open(...gone());
    const dialog = await app.ask(GONE);
    await twiceOnTheWay(app, within(dialog).getByRole('button', MOVE));
    await saysOnce('4 Installments moved to Recently Deleted.');
    expect(await app.stored('BIN')).toBe(4);
    expect(await app.stored('DELETE')).toBe(4);
  });

  it('is off while the save waits, and says it only once it is written', async () => {
    const app = await open(...gone());
    app.refuse();
    await app.move(GONE);
    const button = screen.getByRole('button', MOVE);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await app.user.click(button);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(ANY_TOAST)).toBeNull();

    await app.mend();
    await saysOnce('4 Installments moved to Recently Deleted.');
    await isGone(GONE);
    expect(await app.stored('BIN')).toBe(4);
  });

  it('says that nothing was changed when it fails, and can be pressed again', async () => {
    const app = await open(...gone());
    await app.ask(GONE);
    app.failNext(1, 'FROM entries');
    await app.confirm();
    await saysOnce(FAILED);
    expect(notice(GONE)).toBeVisible();
    expect(await app.left()).toEqual(times(4, 'gone'));
    await app.move(GONE);
    await isGone(GONE);
    expect(await app.left()).toEqual([]);
  });

  it('says when it could not be checked', async () => {
    const app = await open(...gone());
    const land = app.hold();
    await app.move(GONE);
    app.failNext(3, UNDO_CHECK);
    land();
    await saysOnce(UNCHECKED);
    await isGone(GONE);
    expect(await app.left()).toEqual([]);
  });

  it('says it too when the save waited and could not be checked', async () => {
    const app = await open(...gone());
    app.refuse();
    await app.move(GONE);
    app.failNext(3, UNDO_CHECK);
    await app.mend();
    expect(await screen.findAllByText(UNCHECKED, {}, { timeout: 4000 })).toHaveLength(1);
  });

  it('moves nothing when there are more rows than the open dialog named', async () => {
    const app = await open(...gone(3));
    const dialog = await app.ask(
      "3 Installments belong to a loan that no longer exists. They can't be paid.",
    );
    await app.meanwhile(entrySeed(rowsOf('gone', FOUR).slice(3)));
    await comeBack(app);
    expect(screen.getByText(GONE)).toBeInTheDocument();
    expect(dialog).toHaveAccessibleName(CONFIRM_3);
    await app.confirm();
    expect(await app.stored('DELETE')).toBe(0);
    expect(await app.left()).toEqual(times(4, 'gone'));
    expect(notice(GONE)).toBeVisible();
    expect(screen.queryByText(ANY_TOAST)).toBeNull();
  });

  it('does not ask again by itself when the notice went and came back', async () => {
    const app = await open(...gone());
    await app.ask(GONE);
    app.failNext(1, 'AS in_bin');
    await comeBack(app);
    expect(screen.queryByRole('dialog')).toBeNull();
    await comeBack(app);
    expect(await screen.findByText(GONE)).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('writes nothing when the Loan is back meanwhile, and the notice goes', async () => {
    const app = await open(...gone(), ...binned());
    await app.ask(GONE);
    await app.meanwhile([BACK]);
    await app.confirm();
    await isGone(GONE);
    expect(notice(BINNED)).toBeVisible();
    expect(await app.stored('DELETE')).toBe(0);
    expect(screen.queryByText(ANY_TOAST)).toBeNull();
  });

  it('writes nothing when one of several Loans is back, and shows the rest', async () => {
    const app = await open(...gone(3), ...entrySeed(rowsOf('also', FOUR.slice(0, 1))));
    await app.ask(GONE);
    await app.meanwhile([BACK]);
    await app.confirm();
    expect(
      await screen.findByRole('status', { name: /^1 Installment belongs to a loan that no/ }),
    ).toBeVisible();
    expect(await app.stored('DELETE')).toBe(0);
  });
});

it('gives the focus to the next control when the notice goes', async () => {
  const app = await open(...gone(), ...binned());
  await app.move(GONE);
  await isGone(GONE);
  expect(within(notice(BINNED)).getByRole('button', MOVE)).toHaveFocus();
  await app.move(BINNED);
  await isGone(BINNED);
  expect(screen.getByRole('region', { name: 'Due now' })).toContainElement(
    document.activeElement as HTMLElement,
  );
});
