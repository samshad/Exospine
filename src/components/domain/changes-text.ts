/** "1 change", "3 changes": how many changes wait to be saved, or were lost. */
export const changesText = (count: number): string =>
  count === 1 ? '1 change' : `${String(count)} changes`;
