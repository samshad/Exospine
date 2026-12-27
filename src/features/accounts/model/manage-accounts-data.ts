import type { LoadStatus } from '@/shared/lib/load-status';
import type { Account, AccountId } from '@/domain';

export interface ManageAccountsData {
  readonly status: LoadStatus;
  /** Every Account (Closed too) in the order the user is arranging. */
  readonly accounts: readonly Account[];
  readonly saving: boolean;
  /** True while the shown order differs from the saved one and Done hasn't saved it. */
  readonly shouldBlock: (leave: {
    readonly nextLocation: { readonly pathname: string };
  }) => boolean;
  /** Drop `id` into the place of the row at `index`. */
  readonly onMoveTo: (id: AccountId, index: number) => void;
  readonly onDone: () => void;
}

/** True for a row's Edit address; leaving for it keeps the unsaved order (#78). */
export function opensRowEditor(pathname: string): boolean {
  return /^\/accounts\/[^/]+\/edit$/.test(pathname);
}
