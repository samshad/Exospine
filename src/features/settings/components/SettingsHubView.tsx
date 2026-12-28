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
import { HOME_AND_BUSINESS_BOOKS_TEXT } from '@/shared/lib/common-texts';
import { ChevronRightIcon } from 'lucide-react';
import { type ReactNode } from 'react';
import { Link } from 'react-router';

import type { ScheduledSettingsState } from '../model/scheduled-settings';
import type { SettingsTaxState } from '../model/settings-tax';
import { ClearDeviceDialog } from './ClearDeviceDialog';
import { ScheduledEntriesRows, SettingSwitchRow } from './ScheduledEntriesRows';
import { SettingsPlanCard } from './SettingsPlanCard';
import { SettingsTaxCard } from './SettingsTaxCard';
import { VersionLine } from './VersionLine';

interface HubLinkCardProps {
  readonly title: string;
  readonly description: string;
  readonly to: string;
  readonly action?: ReactNode;
}

function HubLinkCard({ title, description, to, action }: HubLinkCardProps) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        <CardDescription className="break-words">{description}</CardDescription>
        {action}
      </CardHeader>
      <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button asChild variant="outline" className="w-full justify-between sm:w-auto">
          <Link to={to}>
            <span>{title}</span>
            <ChevronRightIcon aria-hidden="true" className="size-4" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export interface SettingsHubViewProps {
  readonly tax: SettingsTaxState;
  readonly taxRates?: ReactNode;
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
}

const WORKSPACE_TOOLS = [
  {
    to: '/settings/categories',
    label: 'Manage Categories',
    description: 'Groups, subcategories & icons',
  },
  {
    to: '/settings/books',
    label: 'Books',
    description: HOME_AND_BUSINESS_BOOKS_TEXT,
  },
  {
    to: '/settings/saved-titles',
    label: 'Saved Titles',
    description: 'Auto-title rules & defaults',
  },
  {
    to: '/settings/recently-deleted',
    label: 'Recently Deleted',
    description: 'Restore anything you deleted',
  },
] as const;

/** 6-card Settings hub (`/settings`) matching 03 §2.7.1 responsive layout. */
export function SettingsHubView({
  tax,
  taxRates,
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
}: SettingsHubViewProps) {
  return (
    <section className="flex flex-col gap-6">
      <SettingsPageHeader
        kicker="Workspace Preferences"
        title="Settings"
        subtitle="Formatting, entries, backup, and workspace tools."
      />

      <div className="grid grid-cols-1 gap-4 min-[880px]:grid-cols-2">
        <HubLinkCard
          title="Formatting & Regional"
          description="Main currency, number format, short numbers, percentages, clock, and week start."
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

        <HubLinkCard
          title="Data & Backup"
          description="Download a Backup, restore from a file, or export and import CSV."
          to="/settings/data-backup"
          action={
            persisted !== null ? (
              <CardAction>
                <Badge variant={persisted ? 'secondary' : 'outline'}>
                  {persisted ? 'Protected' : 'Not protected'}
                </Badge>
              </CardAction>
            ) : undefined
          }
        />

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
        </Card>
      </div>

      <ClearDeviceDialog
        open={clearDialogOpen}
        isPending={isClearing}
        isExportingBackup={isExportingBackup}
        onDownloadBackup={onDownloadBackup}
        onOpenChange={onClearDialogOpenChange}
        onConfirm={onConfirmClearDevice}
      />

      <VersionLine version={version} onCopy={onCopyVersion} />
    </section>
  );
}
