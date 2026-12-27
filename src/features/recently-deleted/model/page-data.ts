import type { LoadStatus } from '@/shared/lib/load-status';
import type { Account, AccountId, CurrencyCode, RetentionDays } from '@/domain';

import type { DeletedGroup, DeletedRow } from './deleted-groups';
import type { LinkNoun, Refusal } from './restore-messages';

/** What the Budget, Goal and Loan "is in Recently Deleted" dialogs do. */
interface LinkChoiceCallbacks {
  onRestoreBoth: () => void;
  onRestoreWithout: () => void;
  onCancel: () => void;
}

/** The one dialog open on the page, with the callbacks it needs. */
export type PageDialog =
  | {
      kind: 'closed-account';
      row: DeletedRow;
      currency: CurrencyCode;
      targets: readonly Account[];
      preselect: AccountId | null;
      onRestore: (accountId: AccountId) => void;
      onCancel: () => void;
    }
  | ({ kind: 'link-in-bin'; noun: LinkNoun; name: string } & LinkChoiceCallbacks)
  | {
      kind: 'refusal';
      refusal: Refusal;
      /** Only when the row can come back without its Loan. */
      onRestoreWithoutLoan?: () => void;
      onClose: () => void;
    }
  | { kind: 'contents'; row: DeletedRow; onRestore: () => void; onCancel: () => void }
  | { kind: 'forever'; row: DeletedRow; onConfirm: () => void; onCancel: () => void }
  | { kind: 'empty'; onConfirm: () => void; onCancel: () => void };

export interface RecentlyDeletedPageData {
  status: LoadStatus;
  days: RetentionDays;
  groups: readonly DeletedGroup[];
  /** A write is running: the buttons wait. */
  busy: boolean;
  dialog: PageDialog | null;
  onRestore: (itemId: string) => void;
  onRestoreAll: (groupId: string) => void;
  onDeleteForever: (itemId: string) => void;
  onEmpty: () => void;
  onOpenContents: (itemId: string) => void;
  /** Reads again each query that failed. */
  readonly retry: () => void;
}
