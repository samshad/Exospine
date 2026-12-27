import { ItemNotFound } from '@/components/domain/ItemNotFound';
import { BACK_TO_PLAN_TEXT } from '@/shared/lib/common-texts';
import { PLAN_PATH } from '@/shared/lib/new-entry-address';

import { BUDGET_GONE_TEXT } from '../model/budget-detail-text';

/** What a Budget page shows for a Budget that no longer exists, with the way back to Plan (story 60). */
export function BudgetGone() {
  return <ItemNotFound text={BUDGET_GONE_TEXT} backTo={PLAN_PATH} backText={BACK_TO_PLAN_TEXT} />;
}
