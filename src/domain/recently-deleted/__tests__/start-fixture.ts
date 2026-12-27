import { type CivilDate, type MinorUnits, utcMillis } from '../..';
import { USD } from '../../__tests__/standard-entry-fixtures';

/** What the restore facts hold of an open Lent Loan of 1,000.00; the test gives its id. */
export const LENT_FACTS = {
  isArchived: false,
  currency: USD,
  direction: 'lent' as const,
  principal: 100000 as MinorUnits,
};

/** An untaxed start row of 200.00 made at 0, as the Loan restore facts hold it. */
export const startRow = (rowId: string, date: string) => ({
  rowId,
  date: date as CivilDate,
  amount: 20000 as MinorUnits,
  createdAt: utcMillis(0),
  hasTax: false,
});
