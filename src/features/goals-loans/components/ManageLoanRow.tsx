import { BookPill, MoneyAmount } from '@/components/domain';
import type { Book } from '@/domain';

import { loanEditPath, STATUS_WORDS } from '../model/loan-text';
import type { ManageLoanItem } from '../model/manage-loans';
import { ActiveItemBody } from './ManageItemRow';
import { SettledBadge } from './SettledBadge';

/** "To pay <amount>", "To collect <amount>" or "All settled", then the Book and "Settled" badges. */
function LoanStatus({ item, books }: { item: ManageLoanItem; books: readonly Book[] }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <BookPill bookId={item.bookId} books={books} />
      <SettledBadge settled={item.settled} />
      <span>
        {STATUS_WORDS[item.status]}
        {!item.settled && (
          <>
            {' '}
            <MoneyAmount value={item.remaining} currency={item.currency} />
          </>
        )}
      </span>
    </span>
  );
}

/** The name (opening the editor) and the status of an active Loan row. */
export function ActiveLoanBody({ item, books }: { item: ManageLoanItem; books: readonly Book[] }) {
  return (
    <ActiveItemBody
      name={item.name}
      to={loanEditPath(item.id)}
      status={<LoanStatus item={item} books={books} />}
    />
  );
}
