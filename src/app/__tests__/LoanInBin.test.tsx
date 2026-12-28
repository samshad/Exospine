import { createEntryStatement } from '@/db/repositories/entries-repository';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import {
  type AccountId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type DeleteTarget,
  type Entry,
  type LoanId,
  type MinorUnits,
} from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, itemRow, lunch, NOW, renderBin } from './helpers/bin-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const loan = testLoan({ id: 'l1' as LoanId, name: 'Loan to Sam' });
const row = (id: string, over: Partial<Entry>): Entry =>
  lunch(id, { loanId: loan.id, accountId: null, ...over });
const principal = row('p', {
  kind: 'loan-principal',
  amount: 50000 as MinorUnits,
  occurredOn: '2026-12-01' as CivilDate,
  title: 'Principal',
});
const payment = (amount: number) =>
  row('m1', {
    kind: 'loan-payment',
    direction: 'inflow',
    title: 'Payment',
    amount: amount as MinorUnits,
  });
const loanTarget: DeleteTarget = { type: 'loan', loan, entries: [principal] };

const binWith = (entry: Entry) => [
  { group: 'e', at: NOW - 2000, targets: [entryTarget(entry)] },
  { group: 'l', at: NOW - 1000, targets: [loanTarget] },
];
const IN_BIN = binWith(payment(1000));
/** A payment from the default Account with a Category: valid as a Standard Entry. */
const ACCOUNT_PAYMENT = { ...payment(1000), accountId: DEFAULT_ACCOUNT_ID };
const SEEDS = [loanStatement(loan), createEntryStatement(principal)];
const TITLES = 'SELECT title FROM recently_deleted ORDER BY title';
const ENTRY = "SELECT loan_id AS l, kind AS k FROM entries WHERE id = 'm1'";
const asked = () => screen.findByRole('dialog', { name: 'Loan is in Recently Deleted' });
const restore = async (user: ReturnType<typeof renderBin>['user'], title: string) => {
  await user.click(within(await itemRow(title)).getByRole('button', { name: 'Restore' }));
};

describe('Recently Deleted: a deleted Loan (story 94)', () => {
  it('shows the Loan badge and restores the Loan with its rows as "Loan restored"', async () => {
    const { user, rows } = renderBin(
      [{ group: 'l', at: NOW - 1000, targets: [loanTarget] }],
      SEEDS,
    );
    expect(within(await itemRow('Loan to Sam')).getByText('Loan')).toBeVisible();
    await restore(user, 'Loan to Sam');
    expect(await screen.findByText('Loan restored')).toBeVisible();
    expect(await rows("SELECT name FROM loans WHERE id = 'l1'")).toEqual([{ name: 'Loan to Sam' }]);
    expect(await rows("SELECT id FROM entries WHERE loan_id = 'l1'")).toEqual([{ id: 'p' }]);
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
  });

  it.each(['Restore', 'Restore all'])('writes once on a double click on "%s"', async (name) => {
    const targets = [loanTarget, entryTarget(lunch('m2', { title: 'Lunch' }))];
    const { rows } = renderBin([{ group: 'l', at: NOW - 1000, targets }], SEEDS);
    const list = await itemRow('Lunch');
    const button =
      name === 'Restore'
        ? within(list).getByRole('button', { name })
        : screen.getByRole('button', { name });
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(async () => {
      expect(await rows("SELECT id FROM entries WHERE id = 'm2'")).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.queryByText('Lunch')).toBeNull();
    });
    expect(screen.getAllByText(/restored/)).toHaveLength(1);
  });

  it('asks Restore both / Restore without loan, and Restore both brings the Loan back', async () => {
    const { user, rows } = renderBin(IN_BIN, SEEDS);
    await restore(user, 'Payment');
    const dialog = await asked();
    expect(
      within(dialog).getByText(
        'Loan to Sam is in Recently Deleted. Restore it too, or restore this entry without a loan.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Restore both' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY)).toEqual([{ l: 'l1', k: 'loan-payment' }]);
    expect(await rows("SELECT id FROM loans WHERE id = 'l1'")).toEqual([{ id: 'l1' }]);
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
  });

  it('Restore without loan brings only the Entry as an ordinary one; the Loan stays in the bin', async () => {
    const { user, rows } = renderBin(binWith(ACCOUNT_PAYMENT), SEEDS);
    await restore(user, 'Payment');
    await user.click(within(await asked()).getByRole('button', { name: 'Restore without loan' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY)).toEqual([{ l: null, k: 'standard' }]);
    expect(await rows(TITLES)).toEqual([{ title: 'Loan to Sam' }]);
  });

  it.each([
    ['no Account', payment(1000)],
    ['no Category', { ...ACCOUNT_PAYMENT, categoryId: null }],
  ])(
    'refuses Restore without loan for a row with %s, which is no valid ordinary Entry',
    async (_, entry) => {
      const { user, rows } = renderBin(binWith(entry), SEEDS);
      await restore(user, 'Payment');
      await user.click(within(await asked()).getByRole('button', { name: 'Restore without loan' }));
      const dialog = await screen.findByRole('dialog', { name: 'Cannot restore entry' });
      expect(
        within(dialog).getByText(
          "This entry can't be kept without its loan. Restore the loan first, or delete this entry.",
        ),
      ).toBeVisible();
      expect(await rows(ENTRY)).toEqual([]);
      expect(await rows(TITLES)).toEqual([{ title: 'Loan to Sam' }, { title: 'Payment' }]);
    },
  );

  it('Restore both of a payment above the Loan says why and brings neither back', async () => {
    const { user, rows } = renderBin(binWith(payment(60000)), SEEDS);
    await restore(user, 'Payment');
    await user.click(within(await asked()).getByRole('button', { name: 'Restore both' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore entry' });
    expect(
      within(dialog).getByText('Restoring this would pay more than is left on the loan.'),
    ).toBeVisible();
    expect(await rows(ENTRY)).toEqual([]);
    expect(await rows("SELECT id FROM loans WHERE id = 'l1'")).toEqual([]);
    expect(await rows(TITLES)).toEqual([{ title: 'Loan to Sam' }, { title: 'Payment' }]);
  });

  it('a payment on a closed Account says to restore the Loan first, and stays', async () => {
    const closed = {
      sql: `INSERT INTO accounts (id, name, account_type, currency, is_closed, created_at, updated_at)
        VALUES ('old', 'Old', 'checking', 'CAD', 1, 0, 0)`,
      params: [],
    };
    const { user, rows } = renderBin(
      binWith({ ...ACCOUNT_PAYMENT, accountId: 'old' as AccountId }),
      [closed, ...SEEDS],
    );
    await restore(user, 'Payment');
    const dialog = await asked();
    expect(
      within(dialog).getByText('Restore the loan first, then restore this item.'),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'OK' }));
    expect(await rows(ENTRY)).toEqual([]);
    expect(await rows(TITLES)).toEqual([{ title: 'Loan to Sam' }, { title: 'Payment' }]);
  });

  it('Cancel closes the Loan choice and restores nothing', async () => {
    const { user, rows } = renderBin(IN_BIN, SEEDS);
    await restore(user, 'Payment');
    await user.click(within(await asked()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await rows(TITLES)).toEqual([{ title: 'Loan to Sam' }, { title: 'Payment' }]);
  });
});

describe('Recently Deleted: a payment whose Loan cannot take it (plan section 10 item 11)', () => {
  const refused = async (
    entry: Entry,
    loanSeeds: ReturnType<typeof createEntryStatement>[],
    text: string,
  ) => {
    const { user, rows } = renderBin(
      [{ group: 'e', at: NOW - 1000, targets: [entryTarget(entry)] }],
      loanSeeds,
    );
    await restore(user, entry.title);
    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore entry' });
    expect(within(dialog).getByText(text)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'OK' }));
    expect(await rows(TITLES)).toEqual([{ title: entry.title }]);
    expect(await rows("SELECT id FROM entries WHERE id = '" + entry.id + "'")).toEqual([]);
  };

  it('refuses a payment above what is left, and keeps it in the bin', async () => {
    await refused(
      payment(60000),
      [loanStatement(loan), createEntryStatement(principal)],
      'Restoring this would pay more than is left on the loan.',
    );
  });

  it('refuses a payment on an archived Loan', async () => {
    await refused(
      payment(1000),
      [loanStatement({ ...loan, isArchived: true }), createEntryStatement(principal)],
      'This loan is archived. Restore the loan first, then restore this entry.',
    );
  });

  it('refuses a payment on a settled Loan', async () => {
    const settled = { ...payment(50000), id: 's' as Entry['id'] };
    await refused(
      payment(1000),
      [loanStatement(loan), createEntryStatement(principal), createEntryStatement(settled)],
      'This loan is already settled, so this entry cannot be restored.',
    );
  });

  it('refuses a payment whose Loan was deleted for good', async () => {
    await refused(
      payment(1000),
      [],
      'The loan was deleted for good, so this entry cannot be restored.',
    );
  });

  it('restores a payment that fits', async () => {
    const { user, rows } = renderBin(
      [{ group: 'e', at: NOW - 1000, targets: [entryTarget(payment(1000))] }],
      [loanStatement(loan), createEntryStatement(principal)],
    );
    await restore(user, 'Payment');
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY)).toEqual([{ l: 'l1', k: 'loan-payment' }]);
  });
});
