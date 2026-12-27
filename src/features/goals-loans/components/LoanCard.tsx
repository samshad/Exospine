import { BookPill, MoneyAmount } from '@/components/domain';
import { Badge } from '@/components/ui/badge';
import type { Book } from '@/domain';
import { TriangleAlertIcon } from 'lucide-react';
import { Link } from 'react-router';

import type { LoanCardModel } from '../model/loan-card';
import {
  BORROWED_TEXT,
  LENT_TEXT,
  loanPath,
  NEEDS_LOOK_TEXT,
  STATUS_WORDS,
} from '../model/loan-text';
import { SettledBadge } from './SettledBadge';

/**
 * One Loan: the name on one line, then "Lent" (green) or "Borrowed" (red), the Book and "Settled";
 * the amount left and its status sit on the right. They wrap under the name on a narrow screen.
 */
export function LoanCard({
  card,
  books,
  needsLook = false,
}: {
  card: LoanCardModel;
  books: readonly Book[];
  /** The Loan is stored wrong; its page says how. */
  needsLook?: boolean;
}) {
  const lent = card.direction === 'lent';
  return (
    <li>
      <Link
        to={loanPath(card.id)}
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border p-3 outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate font-medium">{card.name}</span>
          <span className="flex flex-wrap gap-1">
            <Badge variant={lent ? 'default' : 'destructive'}>
              {lent ? LENT_TEXT : BORROWED_TEXT}
            </Badge>
            <BookPill bookId={card.bookId} books={books} />
            <SettledBadge settled={card.settled} />
          </span>
          {needsLook && (
            <span className="flex items-center gap-1.5 text-sm">
              <TriangleAlertIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
              />
              <span className="min-w-0 break-words">{NEEDS_LOOK_TEXT}</span>
            </span>
          )}
        </span>
        <span className="flex flex-col items-end text-sm">
          {!card.settled && <MoneyAmount value={card.remaining} currency={card.currency} />}
          <span className="text-muted-foreground">{STATUS_WORDS[card.status]}</span>
        </span>
      </Link>
    </li>
  );
}
