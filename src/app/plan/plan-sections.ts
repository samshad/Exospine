import type { BookScope } from '@/domain';
import { PlanBudgetsSection } from '@/features/budgets';
import { PlanGoalsSection, PlanLoansSection } from '@/features/goals-loans';
import { BUDGETS_TEXT, GOALS_TEXT, LOANS_TEXT } from '@/shared/lib/common-texts';
import type { ComponentType } from 'react';

export interface PlanSectionEntry {
  id: string;
  /** The accessible name of the section's region. */
  label: string;
  /** Arrives through `lazyNamed`, so a section's code stays out of the main chunk. */
  Section: ComponentType<{ scope: BookScope }>;
}

/**
 * The Plan page's sections in order: one line per section, sorted A to Z by `id`, append only.
 * M3.3a added Goals; Loans follow with one line.
 */
export const PLAN_SECTIONS: readonly PlanSectionEntry[] = [
  { id: 'budgets', label: BUDGETS_TEXT, Section: PlanBudgetsSection },
  { id: 'goals', label: GOALS_TEXT, Section: PlanGoalsSection },
  { id: 'loans', label: LOANS_TEXT, Section: PlanLoansSection },
];
