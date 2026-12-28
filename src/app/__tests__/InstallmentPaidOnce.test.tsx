import { entrySeed, installmentInterestStatements } from '@/db/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed, rentBill } from './helpers/installment-seed';
import { openKeptApp } from './helpers/kept-app';
import { editor, openSchedule, startClock } from './helpers/schedule-app';

let stopApp: (() => Promise<void>) | undefined;
beforeEach(startClock);
afterEach(async () => {
  // A test that ends early leaves a kept payment, and the module keeps its Loan held.
  await stopApp?.();
  vi.useRealTimers();
});

const HELD_BACK = 'Already paid. This payment was not recorded.';
const BANNER = /changes? not saved/;
const LEFT_OUT = 'Paid 0 entries. 1 could not be paid.';

/** The app over the Loan, stopped when the test ends. */
function openLoan(path: string, more = entrySeed([])) {
  const app = openSchedule(path, [...installmentLoanSeed(), ...more]);
  stopApp = app.stop;
  return app;
}

/** The same with a storage that refuses new Entries until `recover`. */
async function openBroken(path: string) {
  const { user, rows, write } = openLoan(path);
  await screen.findAllByRole('button', { name: /Pay now|Mark paid/ });
  const breakWrites = () =>
    write(
      "CREATE TRIGGER no_entries BEFORE INSERT ON entries BEGIN SELECT RAISE(ABORT, 'broken'); END",
    );
  /** The first write drops the fault, the second one retries what waits. */
  const recover = () =>
    act(async () => {
      await write('DROP TRIGGER no_entries');
      await write('DELETE FROM entries WHERE 0');
    });
  const counts = async () => {
    const all = await rows();
    return {
      paid: all.filter((row) => row.status === 'posted' && row.id !== 'i1').length,
      waiting: all.filter((row) => row.status === 'scheduled').length,
    };
  };
  return { user, breakWrites, recover, counts };
}

describe('An Installment pressed twice while storage refuses writes', () => {
  // Pay now keeps a second payment and holds it back once the first is stored. A run holds the Loan,
  // so a second Pay all due leaves it out and there is none to hold back.
  it.each([
    ['Pay now', '/entries/scheduled', '2 changes not saved', 0, 1],
    ['Pay all due', '/entries/scheduled', '1 change not saved', 1, 0],
  ])('%s pays once and says what became of the second', async (...row) => {
    const [name, path, secondUnsaved, leftOut, heldBack] = row;
    const { user, breakWrites, recover, counts } = await openBroken(path);
    const press = async (unsaved: string) => {
      const [button] = await screen.findAllByRole('button', { name });
      if (button === undefined) throw new Error(`no ${name}`);
      await waitFor(() => {
        expect(button).toBeEnabled();
      });
      await user.click(button);
      await waitFor(() => {
        expect(screen.getByText(BANNER)).toHaveTextContent(unsaved);
      });
    };
    await breakWrites();
    await press('1 change not saved');
    await press(secondUnsaved);
    await waitFor(() => {
      expect(screen.queryAllByText(LEFT_OUT)).toHaveLength(leftOut);
    });
    expect(screen.getByText(BANNER)).toHaveTextContent(secondUnsaved);
    expect(screen.queryByText(HELD_BACK)).toBeNull();

    await recover();
    await waitFor(() => {
      expect(screen.queryByText(BANNER)).toBeNull();
    });
    await waitFor(() => {
      expect(screen.queryAllByText(HELD_BACK)).toHaveLength(heldBack);
    });
    for (const said of screen.queryAllByText(HELD_BACK)) expect(said).toBeVisible();
    expect(await counts()).toEqual({ paid: 1, waiting: 3 });
    // The first landed late and quietly; nothing offers to undo the one that was not written.
    expect(screen.queryByText('Payment recorded')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});

describe('An Installment paid while the check after it fails', () => {
  const UNCHECKED =
    "Couldn't check if this payment was saved. Look at your payments before you record it again.";

  it.each([
    ['Pay now', '/entries/scheduled'],
    ['Pay all due', '/entries/scheduled'],
    ['Mark paid', '/entries/i2'],
  ])('%s writes one payment and says to look at it first', async (name, path) => {
    const { user, rows, blindChecks } = openLoan(path);
    if (name === 'Mark paid') {
      const dialog = await editor('Edit entry');
      await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
      await user.click(await screen.findByRole('option', { name: /Cash/ }));
    }
    const [button] = await screen.findAllByRole('button', { name });
    if (button === undefined) throw new Error(`no ${name}`);
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    blindChecks();
    await user.click(button);
    expect(await screen.findByText(UNCHECKED, {}, { timeout: 4000 })).toBeVisible();
    expect(screen.queryByText(/Nothing was changed|Paid \d|Payment recorded/)).toBeNull();
    // The editor closed, so that it cannot be pressed again unseen.
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
    });
    const paid = (await rows()).filter((row) => row.status === 'posted' && row.id !== 'i1');
    expect(paid).toHaveLength(1);
  });

  it('Pay all due keeps the Undo of the bill it did pay, and counts only that', async () => {
    const { user, rows, blindChecks } = openLoan('/entries/scheduled', entrySeed([rentBill()]));
    const button = await screen.findByRole('button', { name: 'Pay all due' });
    blindChecks();
    await user.click(button);
    expect(await screen.findByText(UNCHECKED, {}, { timeout: 4000 })).toBeVisible();
    expect(await screen.findByText('Paid 1 entry.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      const rent = (await rows()).find((row) => row.id === 'rent');
      expect(rent?.status).toBe('scheduled');
    });
  });
});

describe('Pay now on an Installment with interest', () => {
  it('stores the interest and its Category with the payment (#800)', async () => {
    const seed = [...installmentLoanSeed(), ...installmentInterestStatements('l1', 'i2')];
    const app = await openKeptApp('/entries/scheduled', seed);
    stopApp = () => {
      app.stop();
      return Promise.resolve();
    };
    const [button] = await screen.findAllByRole('button', { name: 'Pay now' });
    if (button === undefined) throw new Error('no Pay now');
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await app.user.click(button);
    expect(await screen.findByText('Payment recorded')).toBeInTheDocument();
    const paid = await app.query(
      `SELECT amount, loan_interest_amount AS interest, category_id AS category FROM entries
       WHERE loan_id = 'l1' AND status = 'posted' AND id <> 'i1'`,
    );
    expect(paid).toEqual([{ amount: 29667, interest: 4667, category: 'cat-other-expense' }]);
  });
});
