import { utcMillis, type CurrencyCode, type Entry, type Loan } from '../..';
import { day, entryId, EUR, loan, loanEntry, m } from './loan-fixtures';

export const CAD = 'CAD' as CurrencyCode;

/** The Lent Loan `l1` of 1000.00 in 4 monthly Installments from 10 January 2027. */
export const planLoan = (over: Partial<Loan> = {}): Loan =>
  loan({
    planKind: 'installments',
    installmentCount: 4,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: day('2027-01-10'),
    ...over,
  });

/** One waiting Installment as the app writes it at `time`, 250.00 unless changed. */
export const installment = (due: string, time: number, over: Partial<Entry> = {}): Entry =>
  loanEntry({
    id: entryId(`w-${String(time)}-${due}`),
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day(due),
    dueOn: day(due),
    amount: m(25000),
    createdAt: utcMillis(time),
    ...over,
  });

/** Waiting Installments written at one time, on the given dates of 2027 (`01-10`). */
export const planOf = (time: number, dates: readonly string[], over: Partial<Entry> = {}) =>
  dates.map((date) => installment(`2027-${date}`, time, over));

export const FOUR = ['01-10', '02-10', '03-10', '04-10'] as const;

/** A Posted payment of the Loan, 250.00 unless changed. */
export const paid = (id: string, over: Partial<Entry> = {}): Entry =>
  loanEntry({ id: entryId(id), amount: m(25000), createdAt: utcMillis(2), ...over });

/** The first Principal row of a Loan: money out for a Lent one. */
export const principal = (over: Partial<Entry> = {}): Entry =>
  loanEntry({
    id: entryId('principal'),
    kind: 'loan-principal',
    direction: 'outflow',
    amount: m(100000),
    ...over,
  });

const cad = { currency: CAD };
const mixedPlan = (over: Partial<Entry>) => planOf(1, FOUR.slice(1), over);

/** The faulty Loans as real presses stored them (#663, fix 2): the columns the rule reads. */
export const STORED = {
  /** Archived in one tab while another saved: two plans on other days. */
  doubledArchived: {
    loan: planLoan({ ...cad, principal: m(120000), firstDueDate: day('2027-02-15') }),
    rows: [
      principal({ ...cad, amount: m(120000) }),
      ...planOf(1800439320000, FOUR, { ...cad, amount: m(30000) }),
      ...planOf(1800439380000, ['02-15', '03-15', '04-15', '05-15'], { ...cad, amount: m(30000) }),
    ],
  },
  /** Respread twice: two plans on the same days. */
  doubledRespread: {
    loan: planLoan(cad),
    rows: [principal(cad), ...planOf(1, FOUR, cad), ...planOf(1800439380000, FOUR, cad)],
  },
  /** The currency was changed to EUR; the payment stayed in CAD. */
  mixedCurrency: {
    loan: planLoan({ currency: EUR }),
    rows: [principal({ currency: EUR }), paid('wrong', cad), ...mixedPlan({ currency: EUR })],
  },
  /** The side was changed to Borrowed; the payment stayed money in. */
  mixedSide: {
    loan: planLoan({ ...cad, direction: 'borrowed' }),
    rows: [
      principal({ ...cad, direction: 'inflow' }),
      paid('wrong', cad),
      ...mixedPlan({ ...cad, direction: 'outflow' }),
    ],
  },
} as const;
