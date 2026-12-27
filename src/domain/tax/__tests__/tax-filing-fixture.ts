import { utcMillis, type TaxFiling, type TaxFilingId } from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

export const filing = (
  id: string,
  from: string,
  to: string,
  over: Partial<TaxFiling> = {},
): TaxFiling => ({
  id: id as TaxFilingId,
  periodStart: day(from),
  periodEnd: day(to),
  filedOn: day('2026-07-01'),
  taxLabel: null,
  bookId: null,
  note: null,
  filedFigures: null,
  createdAt: utcMillis(1000),
  updatedAt: utcMillis(1000),
  ...over,
});
