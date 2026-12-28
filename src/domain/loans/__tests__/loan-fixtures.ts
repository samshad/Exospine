import {
  HOME_BOOK_ID,
  parseEntryId,
  parseLoanId,
  type Entry,
  type InstallmentChange,
  type Loan,
  type LoanEntry,
  type WaitingInstallment,
} from '../..';
import { day, EUR, standardEntry, USD } from '../../__tests__/standard-entry-fixtures';
import { m } from '../../__tests__/entry-fixtures';

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error('fixture');
  return r.value;
}

export const loanId = (id: string) => must(parseLoanId(id));
export { day, EUR, m, USD };

/** A Lent Loan of 1000.00 USD, Flexible, from no account. */
export function loan(over: Partial<Loan> = {}): Loan {
  return {
    id: loanId('l1'),
    name: 'Loan to Sam',
    direction: 'lent',
    principal: m(100000),
    currency: USD,
    bookId: HOME_BOOK_ID,
    startMode: 'none',
    accountId: null,
    planKind: 'flexible',
    installmentCount: null,
    intervalCount: null,
    intervalUnit: null,
    firstDueDate: null,
    monthlyPayment: null,
    monthlyPaymentIsManual: false,
    countedCategoryId: null,
    interestCategoryId: null,
    installmentPaymentAmount: null,
    source: null,
    product: null,
    note: null,
    targetDate: null,
    colour: null,
    icon: null,
    emoji: null,
    archivedInstallmentCount: null,
    isPinned: true,
    isArchived: false,
    sortOrder: 0,
    ...over,
  };
}

/** A row of Loan `l1`; Posted, USD, 100.00 unless changed. */
export function row(over: Partial<LoanEntry> = {}): LoanEntry {
  return {
    loanId: 'l1',
    kind: 'loan-payment',
    status: 'posted',
    currency: USD,
    amount: m(10000),
    loanInterestAmount: null,
    ...over,
  };
}

export const entryId = (id: string) => must(parseEntryId(id));

/** A waiting Installment of Loan `l1`. */
export function waiting(id: string, due: string, amount: number): WaitingInstallment {
  return { id: entryId(id), dueOn: day(due), amount: m(amount), interest: null };
}

/** What a plan changes, as `id:amount` (`id:x` for removed), for short assertions. */
export function changesOf(changes: readonly InstallmentChange[]): string[] {
  return changes.map((c) => `${c.id}:${c.amount === null ? 'x' : String(c.amount)}`);
}

/** A posted row of Loan `l1` as a full Entry, dated 2026-02-01. */
export function loanEntry(over: Partial<Entry> = {}): Entry {
  return {
    ...standardEntry(),
    id: entryId('r1'),
    kind: 'loan-payment',
    direction: 'inflow',
    accountId: null,
    categoryId: null,
    loanId: 'l1',
    occurredOn: day('2026-02-01'),
    ...over,
  };
}
