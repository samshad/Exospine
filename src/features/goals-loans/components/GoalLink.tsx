import type { ReactNode } from 'react';
import { Link } from 'react-router';

import type { GoalCardModel } from '../model/goal-card';
import { goalPath } from '../model/goal-text';
import { GoalMeterBody } from './GoalMeterBody';

/**
 * The link of a Goal: its name, an optional status, the meter and amount line, then `children`
 * (the Plan card's pace hint). `nameId` lets a group beside the link be named by the Goal.
 */
export function GoalLink({
  card,
  nameId,
  status,
  children,
}: {
  card: GoalCardModel;
  nameId?: string | undefined;
  status?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Link
      to={goalPath(card.id)}
      className="flex flex-col gap-1 rounded-md outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span id={nameId} className="min-w-0 font-medium wrap-anywhere">
          {card.name}
        </span>
        {status}
      </span>
      <GoalMeterBody card={card} />
      {children}
    </Link>
  );
}
