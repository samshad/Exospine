import { AccountPicker } from '@/components/domain';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { type AccountId, onlyCurrencyAccountsText } from '@/domain';
import { useState } from 'react';

import { bulkMoveTitle } from '../model/bulk-move';
import type { BulkAccountDialogData } from '../model/bulk-move-dialog';

/** "Move to account · N of M": pick one open Account in the rows' currency, then Move. */
export function BulkAccountDialog({ data }: { data: BulkAccountDialogData }) {
  const [accountId, setAccountId] = useState<AccountId | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) data.onCancel();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{bulkMoveTitle('account', data.eligible, data.selected)}</DialogTitle>
          <DialogDescription>{onlyCurrencyAccountsText(data.currency)}</DialogDescription>
        </DialogHeader>
        <AccountPicker accounts={data.targets} value={accountId} onChange={setAccountId} />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={data.saving} onClick={data.onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={accountId === null || data.saving}
            onClick={() => {
              if (accountId !== null) data.onMove(accountId);
            }}
          >
            Move
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
