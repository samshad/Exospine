/** #707 row 7: an empty amount, 0 and too many decimals store nothing. */
import { expect, it, vi } from 'vitest';

import {
  accountLoan,
  chequingPayment,
  openFix,
  setLoanClock,
} from './helpers/loan-amount-fix-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
setLoanClock();

const ZERO = 'Enter an amount above zero';
const FLOOR = 'Enter at least what was already paid or forgiven';
const DECIMALS = 'CAD amounts can have at most 2 decimals';
const paid = chequingPayment(50000);

it.each([
  ['nothing paid, empty', [], '', ZERO],
  ['nothing paid, 0', [], '0', ZERO],
  ['nothing paid, 1.234', [], '1.234', DECIMALS],
  ['a payment, empty', paid, '', FLOOR],
  ['a payment, 0', paid, '0', FLOOR],
  ['a payment, 600.123', paid, '600.123', DECIMALS],
])('row 7: %s: says why and stores nothing', async (_name, payments, typed, text) => {
  const app = await openFix([...accountLoan(), ...payments]);
  const before = await app.rows();
  await app.typeAmount(typed);
  await app.save();
  await app.user.type(app.editor().getByLabelText('Loan name'), '{Enter}');
  await app.settle();
  expect(app.amount()).toHaveAccessibleDescription(new RegExp(text));
  expect(await app.rows()).toEqual(before);
  expect(await app.principal()).toBe(100000);
});
