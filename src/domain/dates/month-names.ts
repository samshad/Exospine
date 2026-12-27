/** The 12 month names, in order. Fixed English; no Intl, no Date. */
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** 1 to 12 for a full month name, its first 3 letters or `sept`, in any case; else null. */
export function monthNumber(word: string): number | null {
  const lower = word.toLowerCase();
  if (lower === 'sept') return 9;
  const index = MONTH_NAMES.findIndex((name) => {
    const full = name.toLowerCase();
    return full === lower || full.slice(0, 3) === lower;
  });
  return index < 0 ? null : index + 1;
}
