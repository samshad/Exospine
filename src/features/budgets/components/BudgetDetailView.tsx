import { HeldHeight } from '@/components/domain/HeldHeight';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DetailHeader, LoadError } from '@/components/domain';
import { type Book, type Budget, isRepeatingBudget } from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';
import { modalState } from '@/shared/lib/modal-route';
import { newEntryForBudgetPath } from '@/shared/lib/new-entry-address';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import {
  ARCHIVED_BADGE_TEXT,
  DETAIL_KICKER,
  DETAIL_LOAD_FAILED_TEXT,
  NEW_ENTRY_TEXT,
} from '../model/budget-detail-text';
import { HISTORY_TITLE } from '../model/history-text';
import {
  budgetEditPath,
  budgetHistoryPath,
  budgetLimitsPath,
  LIMITS_TITLE,
} from '../model/budget-text';
import { type DetailBody, type StepperModel } from '../model/budget-detail-data';
import { BudgetCountedList, type CountedDay } from './BudgetCountedList';
import { BudgetHero } from './BudgetHero';
import { BudgetMetrics } from './BudgetMetrics';
import { BudgetPeriodStepper } from './BudgetPeriodStepper';

export interface BudgetDetailData extends LoadState {
  readonly body: DetailBody | null;
  readonly stepper: StepperModel | null;
  readonly rangeLabel: string | null;
  /** The Entries page narrowed to this Budget and the shown period; null while there is no period. */
  readonly showAllTo: string | null;
  /** A breakdown filter is on: "Show all" clears it instead of leaving the page. */
  readonly filtered: boolean;
  /** The filtered list is still being read: no "nothing here" text yet. */
  readonly listPending: boolean;
  readonly onShowAll: () => void;
  readonly days: readonly CountedDay[];
  readonly books: readonly Book[];
  readonly hasMore: boolean;
  readonly onMore: () => void;
  /** 1 steps back a period, -1 forward. */
  readonly onStep: (delta: 1 | -1) => void;
  readonly onToggle: () => void;
}

/** One Budget: title and actions, the period, hero, metrics and the Entries it counts (stories 48 to 61). */
export function BudgetDetailView({
  budget,
  data,
  charts,
}: {
  budget: Budget;
  data: BudgetDetailData;
  /** The chart cards, shown under the metrics. */
  charts?: ReactNode;
}) {
  const location = useLocation();
  const { body } = data;
  return (
    <div className="flex flex-col gap-4">
      <DetailHeader
        kicker={DETAIL_KICKER[budget.side]}
        titleClassName="flex flex-wrap items-center gap-2 text-2xl font-semibold wrap-anywhere"
        title={
          <>
            {budget.name}
            {budget.isArchived && <Badge variant="secondary">{ARCHIVED_BADGE_TEXT}</Badge>}
          </>
        }
        below={
          data.stepper === null &&
          data.rangeLabel !== null && (
            <p className="text-sm text-muted-foreground">{data.rangeLabel}</p>
          )
        }
        actions={
          <>
            {isRepeatingBudget(budget) && data.stepper === null && (
              <Button asChild variant="outline">
                <Link to={budgetHistoryPath(budget.id)}>{HISTORY_TITLE}</Link>
              </Button>
            )}
            <Button asChild variant="outline">
              <Link to={budgetLimitsPath(budget.id)}>{LIMITS_TITLE}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={budgetEditPath(budget.id)} state={modalState(location)}>
                Edit
              </Link>
            </Button>
            <Button asChild>
              <Link to={newEntryForBudgetPath(budget)} state={modalState(location)}>
                {NEW_ENTRY_TEXT}
              </Link>
            </Button>
          </>
        }
      />
      {data.stepper !== null && <BudgetPeriodStepper stepper={data.stepper} onStep={data.onStep} />}
      <HeldHeight loading={data.status === 'loading'} className="flex flex-col gap-4">
        {data.status === 'error' && (
          <LoadError message={DETAIL_LOAD_FAILED_TEXT} onRetry={data.retry} />
        )}
        {body !== null && (
          <>
            <BudgetHero budget={budget} body={body} onToggle={data.onToggle} />
            <BudgetMetrics metrics={body.metrics} currency={budget.currency} />
            {charts}
            <BudgetCountedList
              days={data.days}
              showAllTo={data.showAllTo}
              filtered={data.filtered}
              pending={data.listPending}
              onShowAll={data.onShowAll}
              books={data.books}
              hasMore={data.hasMore}
              onMore={data.onMore}
            />
          </>
        )}
      </HeldHeight>
    </div>
  );
}
