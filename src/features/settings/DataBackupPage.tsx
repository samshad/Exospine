import { type ReactNode } from 'react';

import { DataBackupView } from './components/DataBackupView';
import { useDataBackup } from './hooks/use-data-backup';

export interface DataBackupPageProps {
  readonly onResetBookScope?: (() => void) | undefined;
  /** The Google Sync section (filled by the app); it can open this page's Clear This Device box. */
  readonly signIn?: ((openClearDevice: () => void) => ReactNode) | undefined;
}

/** Route-level page for `/settings/data-backup`. */
export function DataBackupPage({ onResetBookScope, signIn }: DataBackupPageProps) {
  const { pendingRestore, ...rest } = useDataBackup(onResetBookScope);
  return (
    <DataBackupView
      {...rest}
      signIn={signIn?.(rest.onOpenClearDialog)}
      pendingFileName={pendingRestore?.fileName ?? null}
    />
  );
}
