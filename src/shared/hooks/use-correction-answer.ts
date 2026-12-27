/**
 * What becomes of one correction at a time, also when the Save Tracker keeps it: the Correct
 * balance dialog and the counted-balance strip (#702) say and do the same.
 */
import {
  CORRECTION_EARLIER_NOT_SAVED_TEXT,
  CORRECTION_FAILED_TEXT,
  CORRECTION_REFUSED_TEXT,
  CORRECTION_SAVED_GONE_TEXT,
  CORRECTION_UNCHECKED_TEXT,
  correctionSavedText,
} from '@/shared/lib/correction-text';
import { isRetryingSave, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { guardEveryPress, guardSecondPress } from '@/shared/lib/second-press';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { useWriteOnce } from './use-write-once';

/** `balance`, on `saved`: say the Account's new balance. A save without it says nothing. */
export type CorrectionAnswer<Balance> =
  | { readonly kind: 'saved'; readonly balance?: Balance }
  | {
      readonly kind:
        | 'unchecked'
        | 'account-unavailable'
        | 'account-changed'
        | 'balance-changed'
        | 'question-gone';
    };

export interface CorrectionAnswerOptions<Balance> {
  readonly account: { readonly id: string; readonly name: string };
  readonly readAccounts: () => Promise<{
    readonly isSuccess: boolean;
    readonly data?: readonly { readonly id: string }[] | undefined;
  }>;
  /** Called only once the accounts were read. */
  readonly amountText: (balance: Balance) => string | null;
  /** Reads what is shown besides the Accounts, after a correction was refused. */
  readonly readAgain: () => Promise<unknown>;
  /** A dialog the person can close: then a late success is no news. */
  readonly onClose?: () => void;
}

export interface CorrectionAnswerHandle<Balance> {
  /** `saving`: the press and what is read after it. `kept`: the Save Tracker tries it again later. */
  readonly press: 'idle' | 'saving' | 'kept';
  readonly error: string | null;
  readonly clearError: () => void;
  /** For the `onLate` of the write. */
  readonly late: (answer: CorrectionAnswer<Balance>) => void;
  /** Runs `send`, unless one is on its way. */
  readonly run: (send: () => Promise<CorrectionAnswer<Balance>>) => void;
}

export function useCorrectionAnswer<Balance>({
  account,
  readAccounts,
  amountText,
  readAgain,
  onClose,
}: CorrectionAnswerOptions<Balance>): CorrectionAnswerHandle<Balance> {
  const [press, setPress] = useState<CorrectionAnswerHandle<Balance>['press']>('idle');
  const [error, setError] = useState<string | null>(null);
  const once = useWriteOnce();
  const mounted = useRef(true);
  /** What ends the wait for a correction that was kept. */
  const release = useRef<() => void>(() => undefined);
  const saidUnchecked = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const closeAfter = (late: boolean) => {
    if (onClose !== undefined) {
      if (!mounted.current) return;
      onClose();
    }
    if (late) guardEveryPress();
    else guardSecondPress();
  };

  /** The Account may be gone although its correction was written: then its balance is no balance. */
  const saySaved = async (balance: Balance, late: boolean) => {
    const read = await readAccounts();
    const isGone = read.isSuccess && !read.data?.some(({ id }) => id === account.id);
    closeAfter(late);
    if (isGone) toast(CORRECTION_SAVED_GONE_TEXT);
    else toast(correctionSavedText(read.isSuccess ? amountText(balance) : null));
  };

  const sayOutside = (text: string) => {
    toast.error(text, { description: account.name });
  };

  /** No next press can put it right here, or the person must look first. */
  const closeAndSay = (text: string, late: boolean) => {
    closeAfter(late);
    sayOutside(text);
  };

  /** Under what was pressed, or outside when that is gone meanwhile. */
  const sayHere = (text: string) => {
    if (mounted.current) setError(text);
    else sayOutside(text);
  };

  const tell = async (answer: CorrectionAnswer<Balance>, late: boolean) => {
    if (answer.kind === 'saved') {
      // Closed by the person while it waited: saved after all is no news.
      if (late && onClose !== undefined && !mounted.current) return;
      if (answer.balance === undefined) closeAfter(late);
      else await saySaved(answer.balance, late);
    } else if (answer.kind === 'unchecked') {
      saidUnchecked.current = true;
      closeAndSay(CORRECTION_UNCHECKED_TEXT, late);
    } else if (late && saidUnchecked.current) {
      // The person may have entered it again since, so the reason of this one says nothing now.
      // An answer that is not late belongs to this press: the strip stays, and can be pressed again.
      sayOutside(CORRECTION_EARLIER_NOT_SAVED_TEXT);
    } else if (answer.kind === 'account-unavailable') {
      closeAndSay(CORRECTION_REFUSED_TEXT[answer.kind], late);
    } else if (answer.kind !== 'question-gone') {
      // The sentence says to check what is shown, so that is read again first.
      if (mounted.current) await Promise.all([readAccounts(), readAgain()]);
      sayHere(CORRECTION_REFUSED_TEXT[answer.kind]);
    }
  };

  const attempt = async (send: () => Promise<CorrectionAnswer<Balance>>) => {
    setPress('saving');
    try {
      const freed = new Promise<void>((resolve) => {
        release.current = resolve;
      });
      try {
        await tell(await send(), false);
      } catch (failure) {
        if (!isRetryingSave(failure)) {
          if (failure instanceof UncheckedSaveError) await tell({ kind: 'unchecked' }, false);
          else sayHere(CORRECTION_FAILED_TEXT);
          return;
        }
        setPress('kept');
        void failure.settled.then((saved) => {
          if (!saved) release.current();
        });
        await freed;
      }
    } finally {
      setPress('idle');
    }
  };

  return {
    press,
    error,
    clearError: () => {
      setError(null);
    },
    // Runs with what the press saw, maybe long after it: only refs, setters and `refetch` are current.
    late: (answer) => {
      void tell(answer, true).finally(() => {
        release.current();
      });
    },
    run: (send) => {
      void once(() => {
        setError(null);
        return attempt(send);
      });
    },
  };
}
