import type { PageDialog } from '../model/page-data';
import { AccountClosedDialog } from './AccountClosedDialog';
import { CategoryContentsDialog } from './CategoryContentsDialog';
import { DeleteForeverDialog, EmptyNowDialog, RefusalDialog } from './ConfirmDialogs';
import { LinkInBinDialog } from './LinkInBinDialog';
import { TransferContentsDialog } from './TransferContentsDialog';

/** Renders whichever dialog the page has open. */
export function PageDialogs({ dialog, busy }: { dialog: PageDialog | null; busy: boolean }) {
  switch (dialog?.kind) {
    case undefined:
      return null;
    case 'closed-account':
      return (
        <AccountClosedDialog
          title={dialog.row.title}
          currency={dialog.currency}
          targets={dialog.targets}
          preselect={dialog.preselect}
          busy={busy}
          onRestore={dialog.onRestore}
          onCancel={dialog.onCancel}
        />
      );
    case 'link-in-bin':
      return (
        <LinkInBinDialog
          noun={dialog.noun}
          name={dialog.name}
          busy={busy}
          onRestoreBoth={dialog.onRestoreBoth}
          onRestoreWithout={dialog.onRestoreWithout}
          onCancel={dialog.onCancel}
        />
      );
    case 'refusal':
      return (
        <RefusalDialog
          title={dialog.refusal.title}
          body={dialog.refusal.body}
          busy={busy}
          onRestoreWithoutLoan={dialog.onRestoreWithoutLoan}
          onClose={dialog.onClose}
        />
      );
    case 'contents':
      return dialog.row.itemType === 'category' ? (
        <CategoryContentsDialog
          row={dialog.row}
          busy={busy}
          onRestore={dialog.onRestore}
          onCancel={dialog.onCancel}
        />
      ) : (
        <TransferContentsDialog
          row={dialog.row}
          busy={busy}
          onRestore={dialog.onRestore}
          onCancel={dialog.onCancel}
        />
      );
    case 'forever':
      return (
        <DeleteForeverDialog
          itemTitle={dialog.row.title}
          onConfirm={dialog.onConfirm}
          onCancel={dialog.onCancel}
        />
      );
    case 'empty':
      return <EmptyNowDialog onConfirm={dialog.onConfirm} onCancel={dialog.onCancel} />;
  }
}
