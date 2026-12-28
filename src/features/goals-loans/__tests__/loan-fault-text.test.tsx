import { buildFormattingValue, totalAmountText } from '@/components/domain';
import { useLoan, useLoanEditorRows, useLoanFault } from '@/db/loans';
import { entrySeed, loanStatement, wrapperFor } from '@/db/testing';
import { openBinDatabase, writeBin } from '@/db/testing/bin-fixture';
import {
  type AccountId,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  type Entry,
  type Loan,
  loanActionsOffered,
  sumTotals,
} from '@/domain';
import {
  CAD,
  FOUR,
  paid,
  planLoan,
  planOf,
  principal,
  STORED,
} from '@/domain/loans/__tests__/loan-fault-fixtures';
import { EUR, m } from '@/domain/loans/__tests__/loan-fixtures';
import { moneyText } from '@/test/money-text';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { loanLocks } from '../model/loan-editor';
import { loanFaultNotice, type MoneyWords } from '../model/loan-fault-text';

const { findCurrency, settings } = buildFormattingValue(DEFAULT_FORMATTING_SETTINGS, []);
const WORDS: MoneyWords = {
  findCurrency,
  money: (amount, code) => totalAmountText(amount, findCurrency(code), { settings }),
};
const JPY = 'JPY' as CurrencyCode;
const FLEXIBLE: Partial<Loan> = {
  planKind: 'flexible',
  installmentCount: null,
  intervalCount: null,
  intervalUnit: null,
  firstDueDate: null,
};

/** The Loan read back from the database, as the screens read it. */
async function stored(loan: Loan, rows: readonly Entry[]) {
  const database = await openBinDatabase();
  await writeBin(database, [loanStatement(loan), ...entrySeed([...rows])]);
  const { result } = renderHook(
    () => ({
      item: useLoan(loan.id),
      fault: useLoanFault(loan.id),
      rows: useLoanEditorRows(loan.id),
    }),
    { wrapper: wrapperFor(database) },
  );
  await waitFor(() => {
    const { item, fault, rows: waiting } = result.current;
    expect(item.isSuccess && fault.isSuccess && waiting.isSuccess).toBe(true);
  });
  const { item, fault, rows: read } = result.current;
  if (!item.data || !read.data) throw new Error('no Loan');
  const waiting = sumTotals(read.data.waiting.map((row) => row.amount));
  return { state: { ...item.data, waiting }, fault: fault.data ?? null };
}

const eur = { currency: EUR };
const eurPlan = planOf(1, FOUR.slice(1), eur);
/** A Loan of 1000.00 EUR with the payments given in CAD, and what else is on it. */
const inEur = (
  payments: readonly Entry[],
  over: Partial<Loan> = {},
  more: readonly Entry[] = [],
) => ({
  loan: planLoan({ ...eur, ...over }),
  rows: [principal(eur), ...payments, ...more],
});
/** A Borrowed Loan of 1000.00 CAD whose payments came in. */
const wrongSide = (
  payments: readonly Entry[],
  over: Partial<Loan> = {},
  more: readonly Entry[] = [],
) => ({
  loan: planLoan({ currency: CAD, direction: 'borrowed', ...over }),
  rows: [principal({ currency: CAD, direction: 'inflow' }), ...payments, ...more],
});
const cad = (id: string, amount = 25000) => paid(id, { currency: CAD, amount: m(amount) });
const good = (id: string, amount: number) => paid(id, { ...eur, amount: m(amount) });
const goodOut = paid('good', { currency: CAD, direction: 'outflow', amount: m(10000) });

const B1 = `A payment of ${moneyText('$250.00 CAD')} is in CAD, but this loan is in EUR. It doesn't count toward the loan.`;
const B2 = 'If the loan is in CAD, change it back in Edit loan.';
const B2_RESPREAD = 'If the loan is in CAD, change it back in Edit loan, then press Respread.';
const B3 = `A payment of ${moneyText('$250.00 CAD')} went the wrong way for this loan. It says you borrowed.`;
const B4 =
  'If the payment is right, delete it, change the loan in Edit loan, then restore the payment from Recently Deleted.';
const B6_SIDE = 'If the loan is right, delete the payment, press Respread and record it again.';
const B6_CURRENCY =
  'If the loan is right, delete the payment and press Respread. Then record the payment again, with the amount it was worth in EUR.';
const B7_SIDE = 'If the loan is right, delete the payment and record it again.';
const B7_CURRENCY =
  'If the loan is right, delete the payment. Then record it again, with the amount it was worth in EUR.';
const B8 = "Nothing is left on this loan. If the payment doesn't belong here, delete it.";
const B9 = 'To fix it, restore the loan first.';
const B10 =
  "This payment is more than this loan can take. Don't delete it: you couldn't put it back. Check the amount of the payment and the amount of the loan.";
const B10_FIRST = `${B10} If the loan is for more, change only its amount in Edit loan first.`;
const TWO = "2 payments don't match this loan.";
const ACCOUNT = { startMode: 'account', accountId: 'acc-1' as AccountId } as const;

const STATES = [
  ['b1 b2 b6, currency', STORED.mixedCurrency, [B1, B2, B6_CURRENCY]],
  [
    'b2 with Respread, all four wait',
    inEur([cad('w')], {}, planOf(1, FOUR, eur)),
    [B1, B2_RESPREAD, B6_CURRENCY],
  ],
  [
    'no b2, nothing would be left',
    inEur([cad('w', 100000)], {}, eurPlan),
    [B1.replace('250.00', '1,000.00'), B6_CURRENCY],
  ],
  ['no b2, another payment counts', inEur([cad('w')], {}, [good('g', 10000)]), [B1, B6_CURRENCY]],
  ['b7, currency, Flexible', inEur([cad('w')], FLEXIBLE), [B1, B2, B7_CURRENCY]],
  ['b3 b4 b6, side', STORED.mixedSide, [B3, B4, B6_SIDE]],
  ['no b4, another payment counts', wrongSide([cad('w')], {}, [goodOut]), [B3, B6_SIDE]],
  ['b7, side, Flexible', wrongSide([cad('w')], FLEXIBLE), [B3, B4, B7_SIDE]],
  ['b8, settled', inEur([cad('w')], {}, [good('g', 100000)]), [B1, B8]],
  ['b9, archived', inEur([cad('w')], { isArchived: true }), [B1, B9]],
  [
    'b10, side',
    wrongSide([cad('w', 120000)]),
    [
      B3.replace('250.00', '1,200.00'),
      `${B10} If the loan is for more, change its amount in Edit loan.`,
    ],
  ],
  ['b10, currency', inEur([cad('w', 150000)]), [B1.replace('250.00', '1,500.00'), B10_FIRST]],
  [
    'b10, side, from an Account',
    wrongSide([cad('w', 120000)], ACCOUNT),
    [
      B3.replace('250.00', '1,200.00'),
      `${B10} If the loan is for more, change its amount in Edit loan.`,
    ],
  ],
  [
    'b10, 30,000 JPY on 1,000.00 EUR',
    inEur([paid('w', { currency: JPY, amount: m(30000) })]),
    [
      `A payment of ${moneyText('¥30,000 JPY')} is in JPY, but this loan is in EUR. It doesn't count toward the loan.`,
      B10_FIRST,
    ],
  ],
  [
    'b5, two old currencies: only the loan is right',
    inEur([cad('w'), paid('v', { amount: m(10000) })]),
    [
      TWO,
      'If the loan is right, delete the payments and press Respread. Then record the payments again, with the amounts they were worth in EUR.',
    ],
  ],
  [
    'b1 b6, the payment is wrong in both ways',
    inEur([paid('w', { currency: CAD, direction: 'outflow' })]),
    [B1, B6_CURRENCY],
  ],
  [
    'b3 b4 b6, the wrong payment alone settles the loan',
    wrongSide([cad('w', 100000)]),
    [B3.replace('250.00', '1,000.00'), B4, B6_SIDE],
  ],
  [
    'b2 without Respread, other decimals, Flexible',
    inEur([paid('w', { currency: JPY, amount: m(300) })], FLEXIBLE),
    [
      `A payment of ${moneyText('¥300 JPY')} is in JPY, but this loan is in EUR. It doesn't count toward the loan.`,
      B2.replace('CAD', 'JPY'),
      B7_CURRENCY,
    ],
  ],
  [
    'b7, from an Account, back to fewer decimals, Flexible',
    inEur([paid('w', { currency: JPY, amount: m(300) })], { ...FLEXIBLE, ...ACCOUNT }),
    [
      `A payment of ${moneyText('¥300 JPY')} is in JPY, but this loan is in EUR. It doesn't count toward the loan.`,
      B2.replace('CAD', 'JPY'),
      B7_CURRENCY,
    ],
  ],
  [
    'b10, currency, Flexible',
    inEur([cad('w', 150000)], FLEXIBLE),
    [
      B1.replace('250.00', '1,500.00'),
      `${B10} If the loan is for more, change its amount in Edit loan.`,
    ],
  ],
  [
    'b4, two payments',
    wrongSide([cad('w'), cad('v')]),
    [
      TWO,
      'If the payments are right, delete them, change the loan in Edit loan, then restore the payments from Recently Deleted.',
      'If the loan is right, delete the payments, press Respread and record them again.',
    ],
  ],
  [
    'b8, two payments',
    inEur([cad('w'), cad('v')], {}, [good('g', 100000)]),
    [TWO, "Nothing is left on this loan. If the payments don't belong here, delete them."],
  ],
  [
    'b10, two payments',
    wrongSide([cad('w', 60000), cad('v', 60000)]),
    [
      TWO,
      "These payments are more than this loan can take. Don't delete them: you couldn't put them back. Check the amounts of the payments and the amount of the loan. If the loan is for more, change its amount in Edit loan.",
    ],
  ],
] as const;

describe('the notice of a mixed Loan', () => {
  it.each(STATES)('%s', async (_name, { loan, rows }, lines) => {
    const { state, fault } = await stored(loan, rows);
    if (fault === null) throw new Error('no fault');
    const notice = loanFaultNotice(fault, state, WORDS);
    expect(notice).toEqual({ lines, edit: false });

    // Every step named is open: now for the first way, and once the payments are deleted.
    const wrong = new Set(fault.kind === 'mixed' ? fault.payments.map((row) => row.id) : []);
    const after = (
      await stored(
        loan,
        rows.filter((row) => !wrong.has(row.id)),
      )
    ).state;
    const locks = loanLocks(after.loan, after.paymentsMade > 0, after.otherRows > 0);
    const text = notice.lines.join(' ');
    if (/change it back|change the loan/.test(text)) expect(locks.start).toBe(false);
    const offered = loanActionsOffered(after.loan, after.settled);
    if (text.includes('Respread')) expect(offered.respread).toBe(true);
    if (/record (it|the payments?|them) again/.test(text)) expect(offered.pay).toBe(true);
  });
});

it('says of a doubled Loan what waits, what is left and how to mend it', async () => {
  const { loan, rows } = STORED.doubledRespread;
  const { state, fault } = await stored(loan, rows);
  if (fault === null) throw new Error('no fault');
  expect(loanFaultNotice(fault, state, WORDS)).toEqual({
    lines: [
      `This loan has too many Installments. ${moneyText('$2,000.00 CAD')} is waiting, but only ${moneyText('$1,000.00 CAD')} is left.`,
      'To fix it, open Edit loan, change the number of payments and save. Then look at the dates. Change the number again if you need to.',
    ],
    edit: true,
  });
});
