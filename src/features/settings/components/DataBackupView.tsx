import { SettingsPageHeader } from '@/components/domain';
import { CsvButton } from '@/components/domain/CsvButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DATA_BACKUP_TEXT } from '@/shared/lib/settings-texts';
import { AlertTriangleIcon, DownloadIcon, UploadIcon } from 'lucide-react';
import { type ReactNode, useRef } from 'react';
import { Link } from 'react-router';

import { CREATING_BACKUP_TEXT, DOWNLOAD_BACKUP_TEXT } from './backup-download-texts';
import { ClearDeviceDialog } from './ClearDeviceDialog';
import { RestoreBackupDialog, type RestoreSync } from './RestoreBackupDialog';

const DATA_STAYS_TEXT =
  'Your data is stored only in this browser. Download a Backup regularly to keep a copy.';

interface DataBackupViewProps {
  isExporting: boolean;
  isExportingBackup: boolean;
  isRestoring: boolean;
  hasEntries: boolean;
  onExportFullLedger: () => void;
  onDownloadBackup: () => void;
  onSelectBackupFile: (file: File) => void;
  onCancelRestore: () => void;
  onConfirmRestore: (safetyBackup: boolean) => void;
  pendingFileName: string | null;
  restoreError: string | null;
  restoreSuccess: string | null;
  showPersistenceBanner: boolean;
  isPersistencePending: boolean;
  onRequestPersistence: () => void;
  /** One block above "Backup & Restore". */
  signIn?: ReactNode;
  restoreSync?: RestoreSync | undefined;
  clearDialogOpen: boolean;
  isClearing: boolean;
  onClearDialogOpenChange: (open: boolean) => void;
  onConfirmClearDevice: () => void;
  askWithoutCopy: boolean;
  onConfirmWithoutCopy: () => void;
  filesStayInDrive: boolean;
}

/** Settings Data & Backup page: persistence banner, Backup/Restore, and CSV import/export. */
export function DataBackupView({
  isExporting,
  isExportingBackup,
  isRestoring,
  hasEntries,
  onExportFullLedger,
  onDownloadBackup,
  onSelectBackupFile,
  onCancelRestore,
  onConfirmRestore,
  pendingFileName,
  restoreError,
  restoreSuccess,
  showPersistenceBanner,
  isPersistencePending,
  onRequestPersistence,
  signIn,
  restoreSync,
  clearDialogOpen,
  isClearing,
  onClearDialogOpenChange,
  onConfirmClearDevice,
  askWithoutCopy,
  onConfirmWithoutCopy,
  filesStayInDrive,
}: DataBackupViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <section className="flex flex-col gap-6">
      <SettingsPageHeader
        title={DATA_BACKUP_TEXT}
        subtitle="Download a full Backup, restore from a file, or export and import CSV."
      />
      <p className="text-sm text-muted-foreground">{DATA_STAYS_TEXT}</p>
      {showPersistenceBanner && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangleIcon
              className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <p>Your browser may clear local data when space is low. Download a Backup regularly.</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPersistencePending}
            onClick={onRequestPersistence}
            className="w-full shrink-0 sm:w-auto"
          >
            Request protection
          </Button>
        </div>
      )}
      {signIn}
      <Card>
        <CardHeader>
          <CardTitle>Backup & Restore</CardTitle>
          <CardDescription>
            Save a full copy of your data and synced settings, or restore from a Backup file.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button
              type="button"
              disabled={isExportingBackup}
              onClick={onDownloadBackup}
              className="w-full sm:w-auto"
            >
              <DownloadIcon aria-hidden="true" />
              {isExportingBackup ? CREATING_BACKUP_TEXT : DOWNLOAD_BACKUP_TEXT}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="Restore backup file"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onSelectBackupFile(file);
                event.target.value = '';
              }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              className="w-full sm:w-auto"
            >
              <UploadIcon aria-hidden="true" />
              Restore from a file
            </Button>
          </div>
          {/* The open dialog shows it: one line, so that it is read out once. */}
          {restoreError !== null && pendingFileName === null && (
            <p role="alert" className="text-sm break-words text-destructive">
              {restoreError}
            </p>
          )}
          {restoreSuccess !== null && (
            <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400">
              {restoreSuccess}
            </p>
          )}
        </CardContent>
      </Card>
      {pendingFileName !== null && (
        <RestoreBackupDialog
          key={pendingFileName}
          open
          fileName={pendingFileName}
          hasEntries={hasEntries}
          isRestoring={isRestoring}
          error={restoreError}
          sync={restoreSync}
          onCancel={onCancelRestore}
          onConfirm={onConfirmRestore}
        />
      )}
      <ClearDeviceDialog
        open={clearDialogOpen}
        isPending={isClearing}
        isExportingBackup={isExportingBackup}
        onDownloadBackup={onDownloadBackup}
        onOpenChange={onClearDialogOpenChange}
        onConfirm={onConfirmClearDevice}
        askWithoutCopy={askWithoutCopy}
        onConfirmWithoutCopy={onConfirmWithoutCopy}
        filesStayInDrive={filesStayInDrive}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Export Full Ledger</CardTitle>
            <CardDescription>
              Download every Entry across all Books, Accounts, and statuses as a 43-column v1 CSV.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <CsvButton
              variant="default"
              label="Export Full Ledger CSV"
              busy={isExporting}
              onDownload={onExportFullLedger}
              className="w-full sm:w-auto"
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Import CSV</CardTitle>
            <CardDescription>
              Import Entries from an Exospine CSV export or a bank statement CSV.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link to="/settings/data-backup/import">
                <UploadIcon aria-hidden="true" />
                Import CSV
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
