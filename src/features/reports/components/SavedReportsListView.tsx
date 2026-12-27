import { DetailHeader, LoadError, ReorderList } from '@/components/domain';
import { Button } from '@/components/ui/button';
import type { SavedReport, SavedReportId } from '@/domain';
import { REPORTS_TEXT } from '@/shared/lib/common-texts';
import type { LoadStatus } from '@/shared/lib/load-status';
import { reorderHandleText } from '@/shared/lib/manage-row-texts';
import { Link } from 'react-router';

import {
  BACK_TEXT,
  REPORT_ERROR_TEXT,
  SAVED_LIST_EMPTY_TEXT as EMPTY_TEXT,
  SAVED_LIST_HINT_TEXT as HINT_TEXT,
  SAVED_LIST_TITLE_TEXT as TITLE_TEXT,
  savedReportPath,
} from '../model/custom-report-texts';
import { REPORTS_PATH } from '../model/report-texts';

interface SavedReportsListViewProps {
  status: LoadStatus;
  reports: readonly SavedReport[];
  retry: () => void;
  onMoveTo: (id: SavedReportId, index: number) => void;
}

/** "Saved Custom Reports": every Saved Report as a link, in the order the hub takes its chips from. */
export function SavedReportsListView(page: SavedReportsListViewProps) {
  return (
    <section className="flex flex-col gap-4">
      <DetailHeader
        kicker={REPORTS_TEXT}
        titleClassName="text-2xl font-semibold"
        title={TITLE_TEXT}
        below={
          <>
            <Button asChild variant="link" className="h-auto w-fit p-0">
              <Link to={REPORTS_PATH}>{BACK_TEXT}</Link>
            </Button>
            <p className="text-sm text-muted-foreground">{HINT_TEXT}</p>
          </>
        }
        actions={null}
      />
      {page.status === 'error' && <LoadError message={REPORT_ERROR_TEXT} onRetry={page.retry} />}
      {page.status === 'ready' && page.reports.length === 0 && (
        <p className="py-10 text-center text-muted-foreground">{EMPTY_TEXT}</p>
      )}
      {page.reports.length > 0 && (
        <ReorderList
          items={page.reports}
          handleLabel={reorderHandleText}
          onMoveTo={page.onMoveTo}
          renderRow={(report) => (
            <Link
              to={savedReportPath(report.id)}
              className="min-w-0 flex-1 font-medium wrap-anywhere hover:underline"
            >
              {report.name}
            </Link>
          )}
        />
      )}
    </section>
  );
}
