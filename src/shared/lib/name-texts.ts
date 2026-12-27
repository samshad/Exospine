/** The line under an empty Name, shared by Books and Tax Rates. */
export const NAME_REQUIRED_TEXT = 'Enter a name.';

/** The toast and the first sentence of the restore refusal when the Saved Report list is full. */
export const savedReportsFullText = (max: number) =>
  `Limit of ${String(max)} saved reports reached.`;
