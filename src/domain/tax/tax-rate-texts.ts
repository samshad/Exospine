import type { NumberMarks } from '../money/amount-text';

/** The word for a tax that has no label of its own. */
export const TAX_WORD = 'Tax';

/** The label of a Tax Rate field. */
export const TAX_RATE_FIELD_LABEL = 'Rate %';

/** The chip that picks no tax. */
export const NO_TAX_CHIP = 'No tax';

/** The chip that picks a rate typed by hand. */
export const CUSTOM_RATE_CHIP = 'Custom %';

/** Shown under a Tax Rate field that is not a rate (stories 19, 57), with the person's decimal mark. */
export const taxRateRangeText = (marks: NumberMarks): string =>
  `Enter a tax rate from 0 to 99${marks.decimal}99%.`;
