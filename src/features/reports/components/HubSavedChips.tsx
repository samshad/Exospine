import { Button } from '@/components/ui/button';
import type { SavedReport } from '@/domain';
import { Link } from 'react-router';

import { savedReportPath } from '../model/custom-report-texts';
import { allSavedText, SAVED_REPORTS_PATH } from '../model/report-texts';

/**
 * The Saved Report chips for the hub's action row: one link per report (its name wraps inside the
 * chip), then "All saved (N)" when there are two or more.
 */
export function HubSavedChips({ chips, total }: { chips: readonly SavedReport[]; total: number }) {
  return (
    <>
      {chips.map((report) => (
        <Button
          key={report.id}
          asChild
          variant="outline"
          className="h-auto max-w-full min-w-0 shrink py-1.5 wrap-anywhere whitespace-normal"
        >
          <Link to={savedReportPath(report.id)}>{report.name}</Link>
        </Button>
      ))}
      {total >= 2 && (
        <Button asChild variant="outline">
          <Link to={SAVED_REPORTS_PATH}>{allSavedText(total)}</Link>
        </Button>
      )}
    </>
  );
}
