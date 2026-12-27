import { useCheckedUpdate } from '@/components/domain/use-checked-update';
import { type UpdateAccountResult, useUpdateAccount } from '@/db';
import type { Account } from '@/domain';
import type { WaitingSession } from '@/shared/hooks/use-waiting-session';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { CORRECTION_UNCHECKED_TEXT } from '@/shared/lib/correction-text';
import { toast } from 'sonner';

import { LOCKED_CURRENCY_REASON } from '../model/account-messages';

const sayAccountSaved = (result: UpdateAccountResult) => {
  // Something uses the Account by now, so the stored currency stayed.
  if (result === 'currency-kept') toast(SAVED_TEXT, { description: LOCKED_CURRENCY_REASON });
  else toast(SAVED_TEXT);
};

/** The Save of a stored Account, through the session of its editor. */
export function useAccountUpdate() {
  const send = useCheckedUpdate(useUpdateAccount, 'saved');
  return (session: WaitingSession, account: Account, failedText: string): void => {
    send(session, account, {
      saved: sayAccountSaved,
      unchecked: CORRECTION_UNCHECKED_TEXT,
      failed: failedText,
    });
  };
}
