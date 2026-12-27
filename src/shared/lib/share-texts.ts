/** "34%"; a share of something above zero that rounds to 0 reads "<1%" (never "0%"). */
export const sharePercentText = (percent: number, positive: boolean): string =>
  percent === 0 && positive ? '<1%' : `${String(percent)}%`;

/** A share part's accessible name: "<name>, <amount>, <share>". */
export const sliceNameText = (name: string, amount: string, share: string): string =>
  `${name}, ${amount}, ${share}`;

/** The part with the largest value (the first on a tie); null with no parts. The default readout of a share chart. */
export const biggestSlice = <T extends { readonly value: number }>(
  slices: readonly T[],
): T | null =>
  slices.reduce<T | null>(
    (best, slice) => (best === null || slice.value > best.value ? slice : best),
    null,
  );
