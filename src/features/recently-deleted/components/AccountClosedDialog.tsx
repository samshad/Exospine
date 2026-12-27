import { AccountPicker } from '@/components/domain';
import { Button } from '@/components/ui/button';
import {
  type Account,
  type AccountId,
  type CurrencyCode,
  onlyCurrencyAccountsText,
} from '@/domain';
import { useState } from 'react';

import { MessageDialog } from './MessageDialog';

interface AccountClosedDialogProps {
  title: string;
  currency: CurrencyCode;
  /** Open Accounts in the item's currency, as the domain offered them. */
  targets: readonly Account[];
  /** Starts the picker on this Account (the Default Account when it matches). */
  preselect: AccountId | null;
  busy: boolean;
  onRestore: (accountId: AccountId) => void;
  onCancel: () => void;
}

/** "Account is closed": pick an open Account for the Entry, then Restore (D6). Render only while open. */
export function AccountClosedDialog({
  title,
  currency,
  targets,
  preselect,
  busy,
  onRestore,
  onCancel,
}: AccountClosedDialogProps) {
  const [accountId, setAccountId] = useState<AccountId | null>(preselect);
  return (
    <MessageDialog
      title="Account is closed"
      body={`The account for \u201c${title}\u201d is closed. Pick an open account to restore it to. ${onlyCurrencyAccountsText(currency)}`}
      onDismiss={onCancel}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={accountId === null || busy}
            onClick={() => {
              if (accountId !== null) onRestore(accountId);
            }}
          >
            Restore
          </Button>
        </>
      }
    >
      <AccountPicker
        accounts={targets}
        currency={currency}
        value={accountId}
        onChange={setAccountId}
      />
    </MessageDialog>
  );
}
