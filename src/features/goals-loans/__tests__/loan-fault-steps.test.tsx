/** The steps that the notice of a mixed Loan names, pressed one by one through the hooks of the screens. */
import { buildFormattingValue, totalAmountText } from '@/components/domain';
import { useLoan, useLoanEditorRows, useLoanFault } from '@/db/loans';
import {
  accountStatement,
  categorySeed,
  entrySeed,
  loanStatement,
  testAccount,
  testCategory,
} from '@/db/testing';
import {
  type AccountId,
  ALL_BOOKS_SCOPE,
  type CategoryId,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  type Entry,
  type Loan,
  type LoanId,
  sumTotals,
} from '@/domain';
import {
  CAD,
  FOUR,
  paid,
  planLoan,
  planOf,
  principal,
} from '@/domain/loans/__tests__/loan-fault-fixtures';
import { EUR, m } from '@/domain/loans/__tests__/loan-fixtures';
import { act, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useLoanEditor } from '../hooks/use-loan-editor';
import { useLoanRespread } from '../hooks/use-loan-respread';
import { loanFaultNotice, type MoneyWords } from '../model/loan-fault-text';
import { accountPatch, type LoanForm } from '../model/loan-form';
import { renderLoanAction } from './render-loan-action';

const { findCurrency, settings } = buildFormattingValue(DEFAULT_FORMATTING_SETTINGS, []);
const WORDS: MoneyWords = {
  findCurrency,
  money: (amount, code) => totalAmountText(amount, findCurrency(code), { settings }),
};
const JPY = 'JPY' as CurrencyCode;
/** One open Account in each currency; its id is the code. */
const ACCOUNTS = [CAD, EUR, JPY].map((currency) =>
  testAccount({ id: currency as string as AccountId, name: currency, currency }),
);
const REPAID = testCategory({
  id: 'repaid' as CategoryId,
  name: 'Loan payments',
  kind: 'income',
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-01-20T14:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

function useScreens(id: LoanId, onClose: () => void) {
  return {
    item: useLoan(id),
    fault: useLoanFault(id),
    rows: useLoanEditorRows(id),
    respread: useLoanRespread(id),
    editor: useLoanEditor(onClose, { editId: id, scope: ALL_BOOKS_SCOPE }),
  };
}
type Screens = ReturnType<typeof useScreens>;

function Probe(props: { id: LoanId; onClose: () => void; onData: (data: Screens) => void }) {
  props.onData(useScreens(props.id, props.onClose));
  return null;
}

/** The Loan's page, and a fresh editor after each save. */
function Host({ id, onData }: { id: LoanId; onData: (data: Screens, saves: number) => void }) {
  const [saves, setSaves] = useState(0);
  return (
    <Probe
      key={saves}
      id={id}
      onClose={() => {
        setSaves(saves + 1);
      }}
      onData={(data) => {
        onData(data, saves);
      }}
    />
  );
}

interface Sums {
  readonly left: number;
  readonly waiting: number;
  readonly currency: CurrencyCode;
}

/** Opens the Loan over a real database; `shows` waits until the screens read these sums. */
async function open(over: Partial<Loan>, rows: readonly Entry[]) {
  const loan = planLoan({ countedCategoryId: REPAID.id, ...over });
  let now: Screens | undefined;
  let saves = 0;
  await renderLoanAction(
    <Host
      id={loan.id}
      onData={(data, count) => {
        now = data;
        saves = count;
      }}
    />,
    [
      ...categorySeed([REPAID]),
      ...ACCOUNTS.map(accountStatement),
      loanStatement(loan),
      ...entrySeed([...rows]),
    ],
  );
  const screens = () => {
    if (now === undefined) throw new Error('not rendered');
    return now;
  };
  const state = () => {
    const { item, rows: read } = screens();
    if (!item.data || !read.data) return null;
    return { ...item.data, waiting: sumTotals(read.data.waiting.map((row) => row.amount)) };
  };
  return {
    shows: ({ left, waiting, currency }: Sums) =>
      waitFor(() => {
        expect(screens().fault.isFetching).toBe(false);
        expect(state()).toMatchObject({ remaining: left, waiting, loan: { currency } });
      }),
    notice: () => {
      const sums = state();
      const fault = screens().fault.data;
      if (sums === null || fault === undefined) throw new Error('not read');
      return fault === null ? null : loanFaultNotice(fault, sums, WORDS).lines.join(' ');
    },
    offered: () => screens().respread.offered,
    respread: () => {
      expect(screens().respread.offered).toBe(true);
      act(() => {
        screens().respread.respread();
      });
    },
    /** The editor does not take `patch` as "Loan amount" reads: an error stands there, no save. */
    refuses: async (patch: Partial<LoanForm>) => {
      await waitFor(() => {
        expect(screens().editor.status).toBe('ready');
      });
      act(() => {
        screens().editor.change(patch);
      });
      expect(screens().editor.invalid).toBe(true);
      const before = saves;
      act(() => {
        screens().editor.save();
      });
      expect(screens().editor.errors.amount).toBeDefined();
      expect(saves).toBe(before);
    },
    edit: async (patch: Partial<LoanForm>) => {
      await waitFor(() => {
        expect(screens().editor.status).toBe('ready');
      });
      const before = saves;
      act(() => {
        screens().editor.change(patch);
      });
      expect(screens().editor).toMatchObject({ errors: {}, invalid: false });
      act(() => {
        screens().editor.save();
      });
      await waitFor(() => {
        expect(saves).toBe(before + 1);
      });
    },
  };
}

const eur = { currency: EUR };
/** 1,000.00 EUR, three Installments of 250.00 waiting, and a payment in CAD. */
const inEur = (amount: number) =>
  open(eur, [
    principal(eur),
    paid('wrong', { currency: CAD, amount: m(amount) }),
    ...planOf(1, FOUR.slice(1), eur),
  ]);
const backTo = (code: string) => `If the loan is in ${code}, change it back in Edit loan`;

it('250.00 CAD on 1,000.00 EUR, respread while it does not count', async () => {
  const x = await inEur(25000);
  await x.shows({ left: 100000, waiting: 75000, currency: EUR });
  expect(x.notice()).toContain(`${backTo('CAD')}. If`);
  x.respread();
  await x.shows({ left: 100000, waiting: 100000, currency: EUR });
  expect(x.notice()).toContain(`${backTo('CAD')}, then press Respread.`);
  await x.edit({ currency: CAD });
  await x.shows({ left: 75000, waiting: 100000, currency: CAD });
  x.respread();
  await x.shows({ left: 75000, waiting: 75000, currency: CAD });
  expect(x.notice()).toBeNull();
});

it('1,500.00 CAD on 1,000.00 EUR: the amount, then the currency, then Respread', async () => {
  const x = await inEur(150000);
  await x.shows({ left: 100000, waiting: 75000, currency: EUR });
  expect(x.notice()).toContain('change only its amount in Edit loan first.');
  await x.edit({ amountText: '2,000.00' });
  await x.shows({ left: 200000, waiting: 200000, currency: EUR });
  expect(x.notice()).toContain(`${backTo('CAD')}, then press Respread.`);
  await x.edit({ currency: CAD });
  await x.shows({ left: 50000, waiting: 200000, currency: CAD });
  x.respread();
  await x.shows({ left: 50000, waiting: 50000, currency: CAD });
  expect(x.notice()).toBeNull();
});

it.each([
  ['a payment in CAD on 1,000 JPY', JPY, 1000, CAD, 25000, '1,000.00', 100000],
  ['a payment in JPY on 1,000.00 CAD', CAD, 100000, JPY, 250, '1,000', 1000],
] as const)('%s: the amount typed again', async (_name, is, amount, was, wrong, typed, whole) => {
  const x = await open({ currency: is, principal: m(amount) }, [
    principal({ currency: is, amount: m(amount) }),
    paid('wrong', { currency: was, amount: m(wrong) }),
    ...planOf(1, FOUR.slice(1), { currency: is, amount: m(amount / 4) }),
  ]);
  await x.shows({ left: amount, waiting: (amount / 4) * 3, currency: is });
  expect(x.notice()).toContain(`${backTo(was)}, then press Respread.`);
  await x.edit({ currency: was, amountText: typed });
  await x.shows({ left: whole - wrong, waiting: whole, currency: was });
  x.respread();
  await x.shows({ left: whole - wrong, waiting: whole - wrong, currency: was });
  expect(x.notice()).toBeNull();
});

it('leaves the way back out when nothing would be left: Respread is not offered then', async () => {
  const x = await inEur(100000);
  await x.shows({ left: 100000, waiting: 75000, currency: EUR });
  expect(x.notice()).not.toContain('change it back');
  await x.edit({ currency: CAD });
  await x.shows({ left: 0, waiting: 75000, currency: CAD });
  expect(x.offered()).toBe(false);
});

/** A Loan whose money came from the Account in `is`, with a payment left behind in `was`. */
const fromAccount = (is: CurrencyCode, amount: number, was: CurrencyCode, wrong: number) => {
  const accountId = is as string as AccountId;
  return open(
    {
      currency: is,
      principal: m(amount),
      startMode: 'account',
      accountId,
      countedCategoryId: null,
    },
    [
      principal({ currency: is, amount: m(amount), accountId }),
      paid('wrong', { currency: was, amount: m(wrong), accountId: was as string as AccountId }),
      ...planOf(1, FOUR.slice(1), { currency: is, amount: m(amount / 4) }),
    ],
  );
};
const pick = (code: CurrencyCode) => accountPatch(ACCOUNTS, code as string as AccountId);

it.each([
  ['the same decimals', EUR, 100000, CAD, 25000, 75000, 75000, '.'],
  ['more decimals', JPY, 1000, CAD, 25000, 75000, 100000, ', then press Respread.'],
] as const)(
  'from an Account, back to a currency with %s: the amount stays as it reads',
  async (_name, is, amount, was, wrong, left, waiting, end) => {
    const x = await fromAccount(is, amount, was, wrong);
    await x.shows({ left: amount, waiting: (amount / 4) * 3, currency: is });
    expect(x.notice()).toContain(`${backTo(was)}${end}`);
    await x.edit(pick(was));
    await x.shows({ left, waiting, currency: was });
    if (waiting > left) x.respread();
    await x.shows({ left, waiting: left, currency: was });
    expect(x.notice()).toBeNull();
  },
);

it('from an Account, back to a currency with fewer decimals: the amount typed again', async () => {
  const x = await fromAccount(CAD, 100000, JPY, 250);
  await x.shows({ left: 100000, waiting: 75000, currency: CAD });
  expect(x.notice()).toContain(`${backTo('JPY')}, then press Respread.`);
  await x.refuses(pick(JPY));
  await x.shows({ left: 100000, waiting: 75000, currency: CAD });
  await x.edit({ ...pick(JPY), amountText: '1,000' });
  await x.shows({ left: 750, waiting: 1000, currency: JPY });
  x.respread();
  await x.shows({ left: 750, waiting: 750, currency: JPY });
  expect(x.notice()).toBeNull();
});
