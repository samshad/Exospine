import { BookPill, MoneyAmount } from '@/components/domain';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { AccountId, Book } from '@/domain';
import { StarIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { modalState } from '@/shared/lib/modal-route';
import { accountYearLedgerPath } from '@/shared/lib/report-paths';

import type { AccountCardData } from '../model/account-cards';
import { defaultStaysOpenText } from '../model/close-account';

const PRIMARY_TIP = 'Primary account \u2014 preselected for new entries on this device';
const DEFAULT_TIP =
  "Built-in; can't be closed or deleted. Closed accounts' entries can be copied here.";

interface AccountCardProps {
  card: AccountCardData;
  books: readonly Book[];
  /** Name of the Default Account, for the closed card's note. */
  defaultAccountName: string;
  onMakePrimary: (id: AccountId) => void;
  onClose: (id: AccountId) => void;
}

/** One Account: colour dot, name, code, badges, last four, balance and entry count. */
export function AccountCard({
  card,
  books,
  defaultAccountName,
  onMakePrimary,
  onClose,
}: AccountCardProps) {
  const location = useLocation();
  const label = card.isPrimary ? 'Primary account' : 'Make primary account';
  return (
    <li className="relative flex flex-col gap-2 rounded-lg border p-4 hover:bg-muted/40">
      <div className="flex flex-wrap items-center gap-2">
        {card.colour !== null && (
          <span
            aria-hidden="true"
            className="size-3 shrink-0 rounded-full ring-1 ring-foreground/20"
            style={{ backgroundColor: card.colour }}
          />
        )}
        <h3 className="min-w-0 font-medium wrap-anywhere">
          {/* the link covers the whole card; the star and action buttons sit above it */}
          <Link
            to={`/entries?account=${card.id}`}
            className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
          >
            {card.name}
          </Link>
        </h3>
        <Badge variant="outline">{card.currency}</Badge>
        {card.isPrimary && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="default" className="relative z-10">
                Primary
              </Badge>
            </TooltipTrigger>
            <TooltipContent>{PRIMARY_TIP}</TooltipContent>
          </Tooltip>
        )}
        {card.isDefault && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="secondary" className="relative z-10">
                Default Account
              </Badge>
            </TooltipTrigger>
            <TooltipContent>{DEFAULT_TIP}</TooltipContent>
          </Tooltip>
        )}
        {card.isClosed && <Badge variant="secondary">Closed · Read-only</Badge>}
        {card.bookId !== null && <BookPill bookId={card.bookId} books={books} />}
        <Tooltip>
          <TooltipTrigger asChild>
            {/* span keeps the tooltip reachable while the button is disabled */}
            <span className="relative z-10 ml-auto">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={label}
                aria-pressed={card.isPrimary}
                disabled={card.isClosed}
                onClick={() => {
                  if (!card.isPrimary) onMakePrimary(card.id);
                }}
              >
                <StarIcon className={card.isPrimary ? 'fill-current' : ''} />
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      </div>
      <p className="text-sm text-muted-foreground">{card.lastFour}</p>
      <MoneyAmount
        value={card.balance}
        currency={card.currency}
        className="text-xl font-semibold"
      />
      <p className="text-sm text-muted-foreground">{card.entryLabel}</p>
      <div className="flex flex-wrap items-center gap-2">
        {/* sits above the card link, like the star and Close */}
        <Button asChild variant="outline" size="sm" className="relative z-10">
          <Link to={`/entries?account=${card.id}`}>View Entries</Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="relative z-10">
          <Link to={accountYearLedgerPath(card.id)}>Year Ledger</Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="relative z-10">
          <Link to={`/accounts/${card.id}`}>Details</Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="relative z-10">
          <Link to={`/accounts/${card.id}/edit`} state={modalState(location)}>
            {card.isClosed ? 'Info' : 'Edit'}
          </Link>
        </Button>
        {!card.isClosed && (
          <Tooltip>
            <TooltipTrigger asChild>
              {/* span keeps the tooltip reachable while the button is disabled */}
              <span className="relative z-10 self-start">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={card.isDefault}
                  onClick={() => {
                    onClose(card.id);
                  }}
                >
                  Close account
                </Button>
              </span>
            </TooltipTrigger>
            {card.isDefault && <TooltipContent>{defaultStaysOpenText(card.name)}</TooltipContent>}
          </Tooltip>
        )}
      </div>
      {card.isClosed && (
        <p className="text-sm wrap-anywhere text-muted-foreground">
          Read-only history — copy entries to {defaultAccountName} in Entries.
        </p>
      )}
    </li>
  );
}
