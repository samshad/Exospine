/** What the Close dialog draws and calls; the hook fills it in. */
export interface CloseAccountData {
  readonly title: string;
  readonly text: string;
  /** Shown only when money is left in the Account. */
  readonly warning: string | null;
  /** One block per waiting Entry; empty when none are waiting. */
  readonly items: readonly ClosePlanItemData[];
  readonly saving: boolean;
  readonly confirm: () => void;
  readonly cancel: () => void;
}

/** One waiting Entry in the Close dialog and what the user chose for it. */
export interface ClosePlanItemData {
  readonly key: string;
  /** The Entry's title, or "Untitled". */
  readonly title: string;
  /** "[amount], due [date]". */
  readonly detail: string;
  /** The chosen option: a target Account id, or "stop". */
  readonly value: string;
  readonly options: readonly { value: string; label: string }[];
  readonly choose: (value: string) => void;
}
