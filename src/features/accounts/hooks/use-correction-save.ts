import { totalAmountText, useFormatting } from '@/components/domain';
import { useAccounts, useCorrectBalance } from '@/db';
import type { Account, CurrencyInfo, Entry, TotalAmount } from '@/domain';
import {
  type CorrectionAnswerHandle,
  useCorrectionAnswer,
} from '@/shared/hooks/use-correction-answer';
import { useRef } from 'react';

export interface CorrectionSave {
  readonly press: CorrectionAnswerHandle<TotalAmount>['press'];
  readonly error: string | null;
  readonly clearError: () => void;
  readonly save: (entry: Entry, seen: number, info: CurrencyInfo) => void;
}

/**
 * Writes one correction at a time and says what became of it, also when it was kept for later.
 * `readAgain` reads what the dialog shows besides the Account, after a correction was refused.
 */
export function useCorrectionSave(
  account: Account,
  onClose: () => void,
  readAgain: () => Promise<unknown>,
): CorrectionSave {
  const { settings } = useFormatting();
  const accounts = useAccounts();
  /** The Currency of the correction on its way. */
  const sent = useRef<CurrencyInfo | null>(null);
  const answer = useCorrectionAnswer<TotalAmount>({
    account,
    readAccounts: () => accounts.refetch(),
    amountText: (balance) => sent.current && totalAmountText(balance, sent.current, { settings }),
    readAgain,
    onClose,
  });
  const write = useCorrectBalance(answer.late);

  return {
    press: answer.press,
    error: answer.error,
    clearError: answer.clearError,
    save: (entry, seen, info) => {
      answer.run(() => {
        sent.current = info;
        return write.mutateAsync({ entry, seen });
      });
    },
  };
}
