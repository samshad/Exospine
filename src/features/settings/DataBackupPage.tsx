import { DataBackupView } from './components/DataBackupView';
import { useDataBackup } from './hooks/use-data-backup';

export interface DataBackupPageProps {
  readonly onResetBookScope?: (() => void) | undefined;
}

/** Route-level page for `/settings/data-backup`. */
export function DataBackupPage({ onResetBookScope }: DataBackupPageProps) {
  const { pendingRestore, ...rest } = useDataBackup(onResetBookScope);
  return <DataBackupView {...rest} pendingFileName={pendingRestore?.fileName ?? null} />;
}
