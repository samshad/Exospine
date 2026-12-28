import type {
  Account,
  AccountId,
  AccountPeriodTotals,
  Book,
  BreakdownRow,
  Category,
  CategoryId,
  CategoryKind,
  CurrencyCode,
  TotalAmount,
  UsageCounts,
} from '@/domain';

import type { KeptState } from '@/shared/lib/kept-state';
import type { LoadStatus } from '@/shared/lib/load-status';

import type { AccountDayGroup } from './account-details-entries';
import type { MergeTargetOption } from './merge-account';

export interface AccountDeleteActions {
  readonly usage: UsageCounts | null;
  readonly canDelete: boolean;
  readonly deleting: boolean;
  /** An edit of this Account still waits to be saved: a Delete now would leave it behind. */
  readonly deleteHeld: boolean;
  /** `kept` once a save has failed and is being tried again. */
  readonly deleteWait: KeptState;
  readonly cantDeleteOpen: boolean;
  readonly onOpenCantDelete: () => void;
  readonly onCloseCantDelete: () => void;
  readonly purging: boolean;
  readonly onDelete: () => void;
  readonly onPurgeDeleted: () => void;
}

export interface AccountMergeActions {
  readonly mergePickerOpen: boolean;
  readonly mergeTargets: readonly MergeTargetOption[];
  readonly mergeTarget: Account | null;
  readonly mergeTransferCount: number | null;
  readonly merging: boolean;
  readonly onOpenMerge: () => void;
  readonly onCloseMergePicker: () => void;
  readonly onPickMergeTarget: (target: Account) => void;
  readonly onCloseMergeConfirm: () => void;
  readonly onConfirmMerge: () => void;
}

/** What the Account details View draws and calls; the hook fills it in. */
export interface AccountDetailsData extends AccountDeleteActions, AccountMergeActions {
  /** Error when any of the reads behind the page failed. */
  readonly status: LoadStatus;
  /** Reads the failed queries again. */
  readonly retry: () => void;
  /** True when any amount the page shows is too large. */
  readonly tooLarge: boolean;
  /** Whether the Account may be closed; the Close button shows on it. */
  readonly canClose: boolean;
  /** The stored Account, for the dialogs opened from details. */
  readonly account: Account;
  readonly id: AccountId;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly isClosed: boolean;
  readonly isDefault: boolean;
  /** Signed Minor Units of every Posted Entry, whatever the period. */
  readonly balance: TotalAmount;
  /** True while the Correct balance dialog is open. */
  readonly correcting: boolean;
  readonly onCorrect: () => void;
  readonly onCorrectClose: () => void;
  /** True while the Close confirm is open. */
  readonly closing: boolean;
  readonly onCloseAccount: () => void;
  readonly onCloseAccountDone: () => void;
  /** Null while the period's Entries load (no spinner). */
  readonly totals: AccountPeriodTotals | null;
  readonly side: CategoryKind;
  readonly onSide: (side: CategoryKind) => void;
  /** Null while the Entries or Categories load. */
  readonly rows: readonly BreakdownRow[] | null;
  readonly selectedCategoryId: CategoryId | null;
  readonly onSelectCategory: (id: CategoryId | null) => void;
  /** Null while the filtered Entries load. */
  readonly dayGroups: readonly AccountDayGroup[] | null;
  readonly transferPartners: ReadonlyMap<string, string>;
  readonly categories: readonly Category[];
  readonly books: readonly Book[];
  readonly hasMoreEntries: boolean;
  readonly isLoadingMoreEntries: boolean;
  readonly onLoadMoreEntries: () => void;
}

export type AccountLookup =
  | { readonly status: 'loading' | 'not-found' }
  | { readonly status: 'error'; readonly retry: () => void }
  | { readonly status: 'found'; readonly account: Account };
