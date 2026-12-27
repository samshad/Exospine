import { MoneyAmount } from '@/components/domain';

import type { DeletedRow } from '../model/deleted-groups';

/** The short summary line of a deleted item: amount, date, Account (Accounts for a Transfer). */
export function ItemSummary({ row }: { row: DeletedRow }) {
  const rest = [row.dateText, row.accountText].filter((part) => part !== null && part !== '');
  return (
    <>
      {row.amount !== null && (
        <>
          <MoneyAmount
            value={row.amount.value}
            currency={row.amount.currency}
            {...(row.amount.neutral ? { className: 'text-foreground' } : {})}
          />
          {rest.length > 0 && ' \u00b7 '}
        </>
      )}
      {rest.join(' \u00b7 ')}
    </>
  );
}
