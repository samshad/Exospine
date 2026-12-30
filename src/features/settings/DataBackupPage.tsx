import { type ReactNode } from 'react';

import { DataBackupView } from './components/DataBackupView';
import type { RestoreSync } from './components/RestoreBackupDialog';
import { useDataBackup } from './hooks/use-data-backup';

export interface DataBackupPageProps {
  readonly onResetBookScope?: (() => void) | undefined;
  /** The Google Sync section (filled by the app); it can open this page's Clear This Device box. */
  readonly signIn?: ((openClearDevice: () => void) => ReactNode) | undefined;
  /** What the Restore box needs to know about Sync (filled by the app). */
  readonly restoreSync?: RestoreSync | undefined;
}

/** Route-level page for `/settings/data-backup`. */
export function DataBackupPage({ onResetBookScope, signIn, restoreSync }: DataBackupPageProps) {
  const { pendingRestore, ...rest } = useDataBackup(onResetBookScope);
  return (
    <DataBackupView
      {...rest}
      signIn={signIn?.(rest.onOpenClearDialog)}
      restoreSync={restoreSync}
      pendingFileName={pendingRestore?.fileName ?? null}
    />
  );
}
