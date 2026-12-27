import { DetailHeader } from '@/components/domain';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { REPORTS_TEXT } from '@/shared/lib/common-texts';
import { Link } from 'react-router';

import type { SavedActions } from '../model/custom-report-data';
import { BACK_TEXT, EDITED_TEXT } from '../model/custom-report-texts';
import type { LedgerCsv } from '../model/ledger-owner';
import { REPORTS_PATH } from '../model/report-texts';
import { ReportHeaderActions } from './ReportHeaderActions';

/** The Custom Report's top: kicker, Back to the hub, title (with "Edited"), then the actions. */
export function CustomReportHeader({
  title,
  panelOpen,
  onTogglePanel,
  onSave,
  saved,
  csv,
}: {
  /** "Custom Report", or the Saved Report's name. */
  title: string;
  csv: LedgerCsv;
  panelOpen: boolean;
  onTogglePanel: () => void;
  /** "Save Report" for an unsaved report; null for a Saved Report. */
  onSave: (() => void) | null;
  /** A Saved Report's actions; null for an unsaved report. */
  saved: SavedActions | null;
}) {
  return (
    <DetailHeader
      kicker={REPORTS_TEXT}
      titleClassName="flex min-w-0 flex-wrap items-center gap-x-2 text-2xl font-semibold"
      title={
        <>
          <span className="min-w-0 wrap-anywhere">{title}</span>
          {saved?.edited === true && <Badge variant="outline">{EDITED_TEXT}</Badge>}
        </>
      }
      below={
        <Button asChild variant="link" className="h-auto w-fit p-0">
          <Link to={REPORTS_PATH}>{BACK_TEXT}</Link>
        </Button>
      }
      actions={
        <ReportHeaderActions
          csv={csv}
          panelOpen={panelOpen}
          onTogglePanel={onTogglePanel}
          onSave={onSave}
          saved={saved}
        />
      }
    />
  );
}
