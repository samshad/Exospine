import { SettingsPageHeader } from '@/components/domain';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { SETTINGS_TEXT } from '@/shared/lib/common-texts';
import { DATA_BACKUP_TEXT, FORMATTING_HINT, FORMATTING_TEXT } from '@/shared/lib/settings-texts';
import { ChevronRightIcon } from 'lucide-react';
import { type ReactNode } from 'react';
import { Link } from 'react-router';

import type { ScheduledSettingsState } from '../model/scheduled-settings';
import type { SettingsTaxState } from '../model/settings-tax';
import { WORKSPACE_TOOLS } from '../model/workspace-tools';
import { ClearDeviceDialog } from './ClearDeviceDialog';
import { type HubCardParts, HubLinkCard } from './HubLinkCard';
import { ScheduledEntriesRows, SettingSwitchRow } from './ScheduledEntriesRows';
import { SettingsPlanCard } from './SettingsPlanCard';
import { SettingsTaxCard } from './SettingsTaxCard';
import { VersionLine } from './VersionLine';

export interface SettingsHubViewProps {
  readonly tax: SettingsTaxState;
  readonly taxRates?: ReactNode;
  /** Draws the Data & Backup card with what the app adds to it. */
  readonly dataBackupCard?: ((render: (parts: HubCardParts) => ReactNode) => ReactNode) | undefined;
  readonly autoAddTitles: boolean;
  readonly isAutoAddPending: boolean;
  readonly justSavedAutoAdd: boolean;
  readonly scheduled: ScheduledSettingsState;
  readonly persisted: boolean | null;
  readonly budgetTotalSpent: boolean;
  readonly justSavedBudgetTotal: boolean;
  readonly goalTotalSaved: boolean;
  readonly justSavedGoalTotal: boolean;
  readonly onToggleGoalTotal: (next: boolean) => void;
  readonly onToggleBudgetTotal: (next: boolean) => void;
  readonly clearDialogOpen: boolean;
  readonly isClearing: boolean;
  readonly isExportingBackup: boolean;
  readonly onDownloadBackup: () => void;
  readonly version: string;
  readonly onCopyVersion: () => void;
  readonly onToggleAutoAddTitles: (next: boolean) => void;
  readonly onOpenClearDialog: () => void;
  readonly onClearDialogOpenChange: (open: boolean) => void;
  readonly onConfirmClearDevice: () => void;
  readonly askWithoutCopy: boolean;
  readonly onConfirmWithoutCopy: () => void;
  readonly filesStayInDrive: boolean;
  /** The Erase All Data row of the Danger zone (filled by the app). */
  readonly eraseAll?: ReactNode;
}

/** 6-card Settings hub (`/settings`) matching 03 §2.7.1 responsive layout. */
export function SettingsHubView({
  tax,
  taxRates,
  dataBackupCard,
  autoAddTitles,
  isAutoAddPending,
  justSavedAutoAdd,
  scheduled,
  persisted,
  budgetTotalSpent,
  justSavedBudgetTotal,
  onToggleBudgetTotal,
  goalTotalSaved,
  justSavedGoalTotal,
  onToggleGoalTotal,
  clearDialogOpen,
  isClearing,
  isExportingBackup,
  onDownloadBackup,
  version,
  onCopyVersion,
  onToggleAutoAddTitles,
  onOpenClearDialog,
  onClearDialogOpenChange,
  onConfirmClearDevice,
  askWithoutCopy,
  onConfirmWithoutCopy,
  filesStayInDrive,
  eraseAll,
}: SettingsHubViewProps) {
  const protection =
    persisted === null ? undefined : (
      <Badge variant={persisted ? 'secondary' : 'outline'}>
        {persisted ? 'Protected' : 'Not protected'}
      </Badge>
    );
  const renderDataBackupCard = (parts: HubCardParts) => (
    <HubLinkCard
      title={DATA_BACKUP_TEXT}
      description="Download a Backup, restore from a file, or export and import CSV."
      to="/settings/data-backup"
      {...parts}
      badge={parts.badge ?? protection}
    />
  );

  return (
    <section className="flex flex-col gap-6">
      <SettingsPageHeader
        kicker="Workspace Preferences"
        title={SETTINGS_TEXT}
        subtitle="Formatting, entries, backup, and workspace tools."
      />

      <div className="grid grid-cols-1 gap-4 min-[880px]:grid-cols-2">
        <HubLinkCard
          title={FORMATTING_TEXT}
          description={FORMATTING_HINT}
          to="/settings/formatting"
        />

        <SettingsTaxCard tax={tax} taxRates={taxRates} />

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>
              <h2>Entries</h2>
            </CardTitle>
            <CardDescription className="break-words">
              Save new entry titles automatically when you record entries.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SettingSwitchRow
              id="auto-add-titles-switch"
              label="Auto-add titles"
              caption="Automatically add new titles to Saved Titles."
              checked={autoAddTitles}
              disabled={isAutoAddPending}
              saved={justSavedAutoAdd}
              onCheckedChange={onToggleAutoAddTitles}
            />
            <ScheduledEntriesRows state={scheduled} />
          </CardContent>
        </Card>

        {dataBackupCard ? dataBackupCard(renderDataBackupCard) : renderDataBackupCard({})}

        <SettingsPlanCard
          spent={budgetTotalSpent}
          saved={justSavedBudgetTotal}
          onToggle={onToggleBudgetTotal}
          goalSaved={goalTotalSaved}
          goalFlash={justSavedGoalTotal}
          onToggleGoal={onToggleGoalTotal}
        />

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>
              <h2>Workspace Tools</h2>
            </CardTitle>
            <CardDescription className="break-words">
              Manage categories, Books, Saved Titles, and deleted items.
            </CardDescription>
            <CardAction>
              <Badge variant="secondary">Utilities</Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            {WORKSPACE_TOOLS.map((tool) => (
              <Link
                key={tool.to}
                to={tool.to}
                className="flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-2 transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium">{tool.label}</div>
                  <div className="text-xs break-words text-muted-foreground">
                    {tool.description}
                  </div>
                </div>
                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card className="min-w-0 border-destructive/40 min-[880px]:col-span-2">
          <CardHeader>
            <CardTitle>
              <h2>Danger Zone</h2>
            </CardTitle>
            <CardDescription className="break-words">
              Remove your data from this device only
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm break-words text-muted-foreground">
              Clears all local accounts, entries, and preferences from this browser.
            </p>
            <Button
              type="button"
              variant="destructive"
              onClick={onOpenClearDialog}
              className="w-full shrink-0 sm:w-auto"
            >
              Clear This Device
            </Button>
          </CardContent>
          {eraseAll}
        </Card>
      </div>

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

      <VersionLine version={version} onCopy={onCopyVersion} />
    </section>
  );
}
