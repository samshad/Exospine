import type { ReactNode } from 'react';

import type { LoadStatus } from '@/shared/lib/load-status';
import { PLAN_PATH } from '@/shared/lib/new-entry-address';
import { moreInPlanText } from '@/shared/lib/overview-card-texts';

import { LoadError } from './LoadError';
import { OverviewCard } from './OverviewCard';

/** What a planning card's page gives its shell: the load state, the empty text and the rows left over. */
export interface PlanningCardPage {
  readonly status: LoadStatus;
  readonly retry: () => void;
  /** The empty text; null when rows show. */
  readonly empty: string | null;
  /** How many rows did not fit: the "+N more in Plan" link when above zero. */
  readonly more: number;
}

/**
 * The state shell of an Overview planning card (Budgets, Goals & Loans): a 96 px blank while it
 * loads (nothing under `hideWhenEmpty`), nothing when known to be empty under `hideWhenEmpty`, the
 * card's own load error with Retry, else the card with its empty text above the rows and, once
 * ready, "+N more in Plan". Import by path, not through the barrel, like `OverviewCard`.
 */
export function PlanningCard({
  title,
  link,
  page,
  loadFailedText,
  hideWhenEmpty,
  children,
}: {
  title: string;
  link: { to: string; text: string };
  page: PlanningCardPage;
  loadFailedText: string;
  hideWhenEmpty: boolean;
  /** The rows, shown once ready. */
  children: ReactNode;
}) {
  const { status, retry, empty, more } = page;
  if (status === 'loading') {
    return hideWhenEmpty ? null : <div aria-hidden className="h-24" />;
  }
  const ready = status === 'ready';
  if (ready && empty !== null && hideWhenEmpty) return null;
  const overflow = ready && more > 0 ? { to: PLAN_PATH, text: moreInPlanText(more) } : undefined;
  return (
    <OverviewCard title={title} link={link} overflow={overflow}>
      {status === 'error' && <LoadError message={loadFailedText} onRetry={retry} />}
      {ready && empty !== null && <p className="text-sm text-muted-foreground">{empty}</p>}
      {ready && children}
    </OverviewCard>
  );
}
