import { useSetTopBarScope } from '@/components/domain';
import { useTaxFilings, useTaxPaid } from '@/db/tax';
import { ALL_BOOKS_SCOPE, EMPTY_FILTER, filterToSearch } from '@/domain';

import type { FiledMoney } from '../model/filed-lines';
import { unfiledText } from '../model/tax-payment-texts';
import { unfiledPaid } from '../model/unfiled-payments';

const HREF = `/entries?${filterToSearch({ ...EMPTY_FILTER, types: ['tax-settlement'] })}`;

/** The lines that name those payments, and the way to all tax payments; none until both reads are there. */
export function useUnfiledPayments(money: FiledMoney) {
  const paid = useTaxPaid().data;
  const filings = useTaxFilings().data;
  const setTopBarScope = useSetTopBarScope();
  const sums = paid === undefined || filings === undefined ? [] : unfiledPaid(paid, filings);
  return {
    lines: sums.map(({ currency, amount }) => unfiledText(money.format(currency, amount))),
    href: HREF,
    // Entries follows the top bar, and these may be of any Book.
    onOpen: () => {
      setTopBarScope(ALL_BOOKS_SCOPE);
    },
  };
}
