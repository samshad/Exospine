/** A Loan edit that the Save Tracker kept is checked again on the Loan as it is when it lands. */
import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import { testLoan } from '@/db/testing';
import { type CategoryId, type CivilDate, type EntryId, type LoanId, utcMillis } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import {
  CHANGED,
  EDIT_CHECK,
  GONE,
  loanSet,
  openLoanEdit,
  paid,
  SAVED,
  UNCHECKED,
} from './helpers/loan-edit-app';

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

const NAME = 'Loan name';
const AMOUNT = 'Loan amount';
const LEFT = [25000, 25000, 25000, 25000];

/** A name typed and saved while storage refuses, then the editor is closed. */
async function keptRename() {
  const app = await openLoanEdit(installmentLoanSeed());
  await app.type(NAME, 'Auto');
  app.refuse();
  await app.save();
  await app.close();
  return app;
}

describe('a kept Loan edit, the editor closed', () => {
  it('row 1: is written once storage works, without a word', async () => {
    const app = await keptRename();
    await app.mend();
    expect(await app.loan()).toMatchObject({ name: 'Auto' });
    expect(app.said()).toEqual([]);
    expect(app.unsaved()).toBe(0);
  });

  it('rows 2, 9: is planned again after a payment', async () => {
    const app = await openLoanEdit(installmentLoanSeed());
    await app.type('Number of payments', '3');
    app.refuse();
    await app.save();
    await app.close();
    await app.meanwhile(paid());
    await app.mend();
    expect(await app.waiting()).toEqual([37500, 37500]);
    expect(app.said()).toEqual([]);
  });

  it('row 7: says GONE for a deleted Loan and adds no Installment', async () => {
    const app = await keptRename();
    await app.meanwhile([
      { sql: "DELETE FROM entries WHERE loan_id = 'l1'" },
      { sql: "DELETE FROM loans WHERE id = 'l1'" },
    ]);
    await app.mend();
    expect(await app.waiting()).toEqual([]);
    expect(app.said()).toEqual([GONE('Auto')]);
    expect(app.unsaved()).toBe(0);
  });

  it('row 8: says CHANGED for a Loan that was deleted and put back', async () => {
    const app = await keptRename();
    await app.meanwhile([loanSet('created_at = created_at + 1')]);
    await app.mend();
    expect(await app.loan()).toMatchObject({ name: 'Car loan' });
    expect(app.said()).toEqual([CHANGED('Auto')]);
  });

  it('row 12: leaves the edit of another tab and says CHANGED once', async () => {
    const app = await keptRename();
    await app.meanwhile([loanSet("name = 'Van'")]);
    await app.mend();
    expect(await app.loan()).toMatchObject({ name: 'Van' });
    expect(app.said()).toEqual([CHANGED('Auto')]);
    await app.retry();
    expect(app.said()).toEqual([CHANGED('Auto')]);
  });

  it('row 16: keeps the currency of a paid Loan, says CHANGED once, and is no dead end', async () => {
    const app = await openLoanEdit(installmentLoanSeed());
    await app.user.click(app.editor().getByRole('radio', { name: /EUR/ }));
    app.refuse();
    await app.save();
    await app.close();
    await app.meanwhile(paid());
    await app.mend();
    expect(await app.loan()).toMatchObject({ currency: 'CAD' });
    expect(await app.waiting()).toEqual(LEFT);
    expect(app.said()).toEqual([CHANGED('Car loan')]);
    // Condition 4: opened again it shows what is stored, and a new name saves.
    await app.reopen('Car loan');
    expect(app.editor().getByRole('radio', { name: /CAD/ })).toBeChecked();
    await app.type(NAME, 'Auto');
    await app.save();
    await app.closed();
    expect(await app.loan()).toMatchObject({ name: 'Auto', currency: 'CAD' });
    expect(app.said()).toEqual([CHANGED('Car loan'), SAVED]);
  });

  it('strict: another stamp, order and calculated payment is CHANGED', async () => {
    const app = await keptRename();
    await app.meanwhile([loanSet('sort_order = sort_order + 1, monthly_payment = 30000')]);
    await app.mend();
    expect(await app.loan()).toMatchObject({ name: 'Car loan' });
    expect(app.said()).toEqual([CHANGED('Auto')]);
  });

  it('row 25: gives up after five plans and says CHANGED once', async () => {
    const app = await keptRename();
    app.changeBefore({
      sql: "UPDATE entries SET updated_at = updated_at + 1 WHERE loan_id = 'l1'",
    });
    await app.retry();
    await waitFor(() => {
      expect(app.said()).toEqual([CHANGED('Auto')]);
    });
    expect(await app.loan()).toMatchObject({ name: 'Car loan' });
  });

  it('row 6: says UNCHECKED once, and no more when another tab changed the Loan', async () => {
    const app = await keptRename();
    await app.meanwhile([loanSet("name = 'Van'")]);
    app.failNext(3, EDIT_CHECK);
    await app.mend();
    await waitFor(
      () => {
        expect(app.said()).toEqual([UNCHECKED('Auto')]);
      },
      { timeout: 4000 },
    );
    await app.finish();
    await app.settle();
    expect(app.said()).toEqual([UNCHECKED('Auto')]);
    expect(await app.loan()).toMatchObject({ name: 'Van' });
  });
});

it('row 13b, moved: an amount that was put back stays, and CHANGED is said once', async () => {
  let row = 0;
  const flexible = createLoanStatements(
    testLoan({
      id: 'l1' as LoanId,
      name: 'Car loan',
      direction: 'borrowed',
      countedCategoryId: 'cat-transport' as CategoryId,
    }),
    '2026-12-01' as CivilDate,
    () => `p${String((row += 1))}` as EntryId,
    utcMillis(1),
  );
  const app = await openLoanEdit(flexible);
  await app.type(AMOUNT, '1200');
  app.loseAnswer();
  await app.save();
  expect(await app.loan()).toMatchObject({ principal: 120000 });
  app.refuse();
  await app.close();
  await app.meanwhile([
    loanSet('principal = 100000'),
    {
      sql: "UPDATE entries SET amount = 100000, updated_at = updated_at + 1 WHERE loan_id = 'l1'",
    },
    loanSet('sort_order = sort_order + 1'),
  ]);
  await app.mend();
  expect(await app.loan()).toMatchObject({ principal: 100000 });
  expect(app.said()).toEqual([CHANGED('Car loan')]);
  expect(screen.queryByRole('dialog')).toBeNull();
});
