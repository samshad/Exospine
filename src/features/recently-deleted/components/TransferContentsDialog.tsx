import { MoneyAmount } from '@/components/domain';

import type { DeletedRow } from '../model/deleted-groups';
import { ContentsDialogShell } from './ContentsDialogShell';
import { ItemSummary } from './ItemSummary';

interface TransferContentsDialogProps {
  row: DeletedRow;
  busy: boolean;
  onRestore: () => void;
  onCancel: () => void;
}

/** What a deleted Transfer holds: title = its summary, one row per half, Cancel and Restore (03 §2.7.6). */
export function TransferContentsDialog({
  row,
  busy,
  onRestore,
  onCancel,
}: TransferContentsDialogProps) {
  return (
    <ContentsDialogShell
      title={<ItemSummary row={row} />}
      description={
        row.halves.length === 1
          ? 'Only one half of this transfer was left, so only that half comes back.'
          : 'Both halves come back together.'
      }
      busy={busy}
      onRestore={onRestore}
      onCancel={onCancel}
    >
      {row.halves.map((half) => (
        <li key={half.id} className="flex items-center justify-between gap-3 px-3 py-2">
          <span className="min-w-0 wrap-anywhere">
            <span className="text-sm text-muted-foreground">{half.label}</span>{' '}
            <span className="font-medium">{half.accountName}</span>
          </span>
          <MoneyAmount value={half.value} currency={half.currency} plusSign />
        </li>
      ))}
    </ContentsDialogShell>
  );
}
