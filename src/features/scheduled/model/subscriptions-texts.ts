import { type CivilDate, formatCivilDate } from '@/domain';

export { SUBSCRIPTIONS_TEXT as SUBSCRIPTIONS_TITLE } from '@/shared/lib/common-texts';
export const PAY_SUBSCRIPTIONS_TEXT = 'Pay Subscriptions';
export const PAY_TEXT = 'Pay';
export const NOTHING_RECURRING_TEXT = 'No subscriptions or repeating entries yet.';

/** "$12.00 a month" (O1). */
export const aMonthText = (amount: string): string => `${amount} a month`;

/** "$144.00 in the next 12 months" (O1). */
export const inNext12MonthsText = (amount: string): string => `${amount} in the next 12 months`;

/** "Next due Dec 10, 2026" (O1). */
export const nextDueText = (date: CivilDate): string => `Next due ${formatCivilDate(date)}`;
