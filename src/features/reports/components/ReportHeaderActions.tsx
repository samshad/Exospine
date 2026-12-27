import { CsvButton } from '@/components/domain/CsvButton';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { EXPORTING_CSV_TEXT, SAVE_CHANGES_TEXT } from '@/shared/lib/common-texts';
import { SIDE_PANEL_QUERY } from '@/shared/lib/layout-queries';
import { EllipsisIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import type { SavedActions } from '../model/custom-report-data';
import {
  CSV_TEXT,
  DELETE_TEXT,
  FILTERS_TEXT,
  MORE_TEXT,
  RENAME_TEXT,
  REVERT_TEXT,
  SAVE_AS_NEW_TEXT,
  SAVE_REPORT_TEXT,
} from '../model/custom-report-texts';
import type { LedgerCsv } from '../model/ledger-owner';

interface Action {
  readonly key: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly onSelect: () => void;
}

/**
 * The header's buttons (rule 12). From 640 px every action of the state shows, in the order of #30:
 * "CSV", "Filters", then "Save Report", or "Rename", "Delete" and, once edited, "Save Changes",
 * "Save as new…", "Revert". Below it only the main actions show ("Save Report" or "Save Changes", and
 * "Filters") and the rest sit in "More".
 */
export function ReportHeaderActions({
  csv,
  panelOpen,
  onTogglePanel,
  onSave,
  saved,
}: {
  csv: LedgerCsv;
  panelOpen: boolean;
  onTogglePanel: () => void;
  /** "Save Report" for an unsaved report; null for a Saved Report. */
  onSave: (() => void) | null;
  saved: SavedActions | null;
}) {
  const wide = useMediaQuery(SIDE_PANEL_QUERY);
  const csvAction: Action = {
    key: 'csv',
    label: csv.busy ? EXPORTING_CSV_TEXT : CSV_TEXT,
    disabled: csv.busy,
    onSelect: csv.download,
  };
  const filters = (
    <Button type="button" variant="outline" aria-expanded={panelOpen} onClick={onTogglePanel}>
      {FILTERS_TEXT}
    </Button>
  );
  const rest: Action[] = [];
  const edits: Action[] = [];
  if (saved !== null) {
    if (saved.edited) {
      edits.push(
        {
          key: 'save-changes',
          label: SAVE_CHANGES_TEXT,
          disabled: saved.busy,
          onSelect: saved.onSaveChanges,
        },
        { key: 'save-as-new', label: SAVE_AS_NEW_TEXT, onSelect: saved.onSaveAsNew },
        { key: 'revert', label: REVERT_TEXT, onSelect: saved.onRevert },
      );
    }
    rest.push(
      { key: 'rename', label: RENAME_TEXT, onSelect: saved.onRename },
      { key: 'delete', label: DELETE_TEXT, disabled: saved.busy, onSelect: saved.onDelete },
    );
  }
  const saveReport: Action[] =
    onSave === null ? [] : [{ key: 'save', label: SAVE_REPORT_TEXT, onSelect: onSave }];

  if (wide) {
    return (
      <>
        <CsvButton label={CSV_TEXT} busy={csv.busy} onDownload={csv.download} icon={false} />
        {filters}
        {[...saveReport, ...rest, ...edits].map(button)}
      </>
    );
  }
  const main = saveReport[0] ?? edits[0];
  const menu = [csvAction, ...edits.slice(1), ...rest];
  return (
    <>
      {main !== undefined && button(main)}
      {filters}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline">
            <EllipsisIcon aria-hidden="true" />
            {MORE_TEXT}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {menu.map((action) => (
            <DropdownMenuItem
              key={action.key}
              disabled={action.disabled === true}
              onSelect={action.onSelect}
            >
              {action.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function button(action: Action): ReactNode {
  return (
    <Button
      key={action.key}
      type="button"
      variant="outline"
      disabled={action.disabled === true}
      onClick={action.onSelect}
    >
      {action.label}
    </Button>
  );
}
