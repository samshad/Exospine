// Texts the Scheduled Entry editor and the Budget editor share for a repeat and its end date. Kept apart from `common-texts` so the eager main chunk does not carry them.
/** Error under an Ends date that falls before the Starts date (Budget and Scheduled editors). */
export const END_BEFORE_START_TEXT = 'The end date is before the start date';
/** The "Every" label of a repeat row (Scheduled Entry editor and Budget Custom repeat). */
export const EVERY_LABEL = 'Every';
/** The accessible name of the repeat unit choices (Scheduled Entry editor and Loan editor). */
export const UNIT_LABEL = 'Unit';
/** The names of the ready-made repeats. */
export const REPEAT_PRESET_LABELS = {
  weekly: 'Weekly',
  'every-2-weeks': 'Every 2 weeks',
  monthly: 'Monthly',
  yearly: 'Yearly',
} as const;
/** The repeat unit choices, in the order they are offered. */
export const UNIT_LABELS: Readonly<Record<'daily' | 'weekly' | 'monthly' | 'yearly', string>> = {
  daily: 'Days',
  weekly: 'Weeks',
  monthly: 'Months',
  yearly: 'Years',
};
