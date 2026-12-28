import {
  checkRestore,
  type CivilDate,
  type Entry,
  type LoanId,
  loanRowsRefused,
  type LoanRestoreFacts,
  type LoanRowsReturn,
  type MinorUnits,
  planGroupRestore,
  type TaxRate,
  utcMillis,
} from '../..';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';
import { chequing, ctx, entryItem } from './fixtures';
import { LENT_FACTS, startRow } from './start-fixture';

export const LOAN = 'loan1' as LoanId;
export const day = (date: string) => date as CivilDate;
export const RATE = { taxRate: 15_000 as TaxRate };
export const taxed = (amount: number) => ({ ...RATE, taxAmount: amount as MinorUnits });

/** A Posted lend row on `date`, made at `createdAt`. */
export const lend = (
  id: string,
  date: string,
  amount: number,
  createdAt: number,
  over: Partial<Entry> = {},
): Entry =>
  standardEntry({
    id: id as never,
    kind: 'loan-principal',
    loanId: LOAN,
    accountId: null,
    direction: 'inflow',
    amount: amount as MinorUnits,
    occurredOn: day(date),
    createdAt: utcMillis(createdAt),
    ...over,
  });

/** The live start row of the Loan, as the restore facts hold it. */
export const live = (date: string, createdAt: number, hasTax: boolean, rowId = 'live') => ({
  ...startRow(rowId, date),
  createdAt: utcMillis(createdAt),
  hasTax,
});

/** The Loan of 1,150.00 with `start` as its one live lend row. */
export const facts = (start: LoanRestoreFacts['start']): LoanRestoreFacts => ({
  loan: {
    id: LOAN,
    ...LENT_FACTS,
    direction: 'borrowed',
    principal: 115000 as MinorUnits,
    startMode: 'none',
  },
  remaining: start?.amount ?? 115000,
  started: start?.amount ?? 115000,
  paid: 0,
  forgiven: 0,
  start,
  waiting: [],
});

export const single = (entry: Entry, loan: LoanRestoreFacts) =>
  checkRestore(entryItem(entry, chequing.id), ctx({ loans: [loan] }));

export const all = (entries: Entry[], loan: LoanRestoreFacts) => {
  const items = entries.map((entry) => entryItem(entry, chequing.id));
  const { restore, kept } = planGroupRestore(items, ctx({ loans: [loan] }));
  return {
    restore: restore.map(({ itemId }) => itemId),
    kept: kept.map(({ item: { itemId }, check }) => [itemId, check]),
  };
};

export const together = (entry: Entry, loan: LoanRestoreFacts, way: LoanRowsReturn) =>
  Object.fromEntries(loanRowsRefused([entry], [loan], way));

export const TAX_REFUSED = { kind: 'loan-refused', reason: 'tax-not-counted' } as const;
