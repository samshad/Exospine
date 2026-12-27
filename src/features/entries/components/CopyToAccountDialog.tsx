import { AccountPicker, UnsavedLine } from '@/components/domain';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  type Account,
  type AccountId,
  type CurrencyCode,
  onlyCurrencyAccountsText,
} from '@/domain';
import { useState } from 'react';

import type { HeldCopy } from '../model/bulk-move-dialog';

interface CopyToAccountDialogProps {
  targets: readonly Account[];
  /** The Account the picker starts on; null leaves it empty. */
  defaultId: AccountId | null;
  currency: CurrencyCode;
  saving: boolean;
  waiting: HeldCopy;
  /** The Book a copy on this Account gets; null when there is no Book to tell apart. */
  bookNameOf: (accountId: AccountId) => string | null;
  onCopy: (accountId: AccountId) => void;
  onCancel: () => void;
}

/** "Copy to account": pick one open Account in the Entry's currency, then Copy. Render it only while open. */
export function CopyToAccountDialog({
  targets,
  defaultId,
  currency,
  saving,
  waiting,
  bookNameOf,
  onCopy,
  onCancel,
}: CopyToAccountDialogProps) {
  const [accountId, setAccountId] = useState<AccountId | null>(defaultId);
  const bookName = accountId === null ? null : bookNameOf(accountId);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Copy to account</DialogTitle>
          <DialogDescription>{onlyCurrencyAccountsText(currency)}</DialogDescription>
        </DialogHeader>
        <div className="min-w-0">
          <AccountPicker accounts={targets} value={accountId} onChange={setAccountId} />
          {/* Stays in place while empty, so that a screen reader reads out each change. */}
          <div role="status" className="text-sm wrap-anywhere text-muted-foreground not-empty:pt-2">
            {bookName !== null && <p>{`Book of the copy: ${bookName}`}</p>}
            {/* The dialog covers the save banner, so it says itself why Copy is off. */}
            {waiting.unsavedCount > 0 && (
              <div className="text-warning">
                <UnsavedLine count={waiting.unsavedCount} />
              </div>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={accountId === null || saving || waiting.held}
            onClick={() => {
              if (accountId !== null) onCopy(accountId);
            }}
          >
            Copy
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
