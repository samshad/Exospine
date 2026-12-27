import { withoutSignJoiner } from '@/domain';

/**
 * The most characters before the currency code that fit on one line on a 320 px phone, by the size
 * in px that the amount starts at: 36 on a page (288 px of room), 30 in a dialog (238 px). Measured
 * with every ISO currency, a minus, the widest digits and no thousands mark. The code may move to
 * the next line. An amount that starts at another size needs its own measured limit here.
 */
const LONGEST_LARGE_AMOUNT = { 36: 13, 30: 13 } as const;

/** Whether an amount's text is too long for its starting size on a phone, so that it needs a smaller one. */
export function isLongAmount(
  amountText: string,
  startSize: keyof typeof LONGEST_LARGE_AMOUNT = 36,
): boolean {
  const beforeCode = withoutSignJoiner(amountText).replace(/\s\S+$/u, '');
  return beforeCode.length > LONGEST_LARGE_AMOUNT[startSize];
}
