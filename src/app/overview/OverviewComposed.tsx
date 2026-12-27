import { OverviewScreen, type OverviewSlots } from '@/features/overview';
import { BudgetsCard } from '@/features/budgets';
import { GoalsLoansCard, LostLoansNotice } from '@/features/goals-loans';
import { DueStrip, RecurringBurnCard } from '@/features/scheduled';
import { TaxChip } from '@/features/tax';
import type { BookScope } from '@/domain';
import { Suspense } from 'react';

/** Overview with its planning cards, following the Book scope; each card loads and fails on its own. */
export function OverviewComposed({ scope }: { scope: BookScope }) {
  const slots: OverviewSlots = {
    strip: (
      <>
        <Suspense fallback={null}>
          <LostLoansNotice />
        </Suspense>
        <Suspense fallback={null}>
          <DueStrip scope={scope} />
        </Suspense>
        <Suspense fallback={null}>
          <TaxChip scope={scope} />
        </Suspense>
      </>
    ),
    main: (hideWhenEmpty) => (
      <Suspense fallback={null}>
        <RecurringBurnCard scope={scope} hideWhenEmpty={hideWhenEmpty} />
      </Suspense>
    ),
    side: (hideWhenEmpty) => (
      <>
        <Suspense fallback={null}>
          <BudgetsCard scope={scope} hideWhenEmpty={hideWhenEmpty} />
        </Suspense>
        <Suspense fallback={null}>
          <GoalsLoansCard scope={scope} hideWhenEmpty={hideWhenEmpty} />
        </Suspense>
      </>
    ),
  };
  return <OverviewScreen scope={scope} slots={slots} />;
}
