import type { LoadStatus } from '@/shared/lib/load-status';
import type { WaitingSessionControls } from '@/shared/hooks/use-waiting-session';

import type { Book, CivilDate, CurrencyInfo } from '@/domain';

import type { AccountErrors, AccountForm } from './account-form';
import type { AccountField } from './account-messages';

export interface FocusRequest {
  readonly field: AccountField;
  readonly tick: number;
}

/** What the Account editor View draws and calls; the hook fills it in. */
export interface AccountEditorData extends WaitingSessionControls {
  /** `info` is a Closed Account: every field read-only. */
  readonly mode: 'new' | 'edit' | 'info';
  readonly loadFailed: boolean;
  readonly status: LoadStatus;
  readonly form: AccountForm;
  readonly errors: AccountErrors;
  /** Every currency in picker order: the Main Currency, the Accounts' currencies, then the rest. */
  readonly currencyChoices: readonly CurrencyInfo[];
  /** The currency cannot change because the Account is used. */
  readonly currencyLocked: boolean;
  readonly books: readonly Book[];
  /** Today: the default and the latest allowed "As of" date. */
  readonly today: CivilDate;
  readonly focusRequest: FocusRequest | null;
  readonly change: (patch: Partial<AccountForm>) => void;
  readonly save: () => void;
  readonly duplicate: {
    readonly open: boolean;
    readonly title: string;
    readonly cancel: () => void;
    readonly addAnyway: () => void;
  };
}
