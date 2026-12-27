import { LoadError } from '@/components/domain';
import { ItemNotFound } from '@/components/domain/ItemNotFound';
import { type BookScope, type SavedReport as SavedReportRow } from '@/domain';
import { BACK_TO_REPORTS_TEXT } from '@/shared/lib/common-texts';
import type { PageAddress } from '@/shared/lib/modal-route';

import { CustomReportView } from './components/CustomReportView';
import { useCustomReport } from './hooks/use-custom-report';
import { useSavedReportLookup } from './hooks/use-saved-report-session';
import { REPORT_ERROR_TEXT, SAVED_REPORT_GONE_TEXT } from './model/custom-report-texts';
import { REPORTS_PATH } from './model/report-texts';

function OpenSavedReport({
  scope,
  report,
  fresh,
  address,
}: {
  scope: BookScope;
  report: SavedReportRow;
  fresh: boolean;
  address?: PageAddress | undefined;
}) {
  const { ready, data } = useCustomReport(scope, address, report, fresh);
  return ready ? <CustomReportView data={data} /> : null;
}

/**
 * A Saved Report on its own page, at `/reports/custom/<id>`: its own filters, Books, period and view
 * settings whatever the top bar's Book says. Loading shows nothing; a failed read has Retry; a deleted
 * or unknown id is "not found". Behind an Entry editor (`address` given) it only reads.
 */
export function SavedReport({
  scope,
  savedReportId,
  address,
}: {
  scope: BookScope;
  savedReportId: string;
  address?: PageAddress | undefined;
}) {
  const lookup = useSavedReportLookup(savedReportId);
  if (lookup.status === 'loading') return null;
  if (lookup.status === 'error') {
    return <LoadError message={REPORT_ERROR_TEXT} onRetry={lookup.retry} />;
  }
  if (lookup.status === 'not-found') {
    return (
      <ItemNotFound
        text={SAVED_REPORT_GONE_TEXT}
        backTo={REPORTS_PATH}
        backText={BACK_TO_REPORTS_TEXT}
      />
    );
  }
  // Keyed, so a write of one report that lands late never changes the page of the next one.
  return (
    <OpenSavedReport
      key={lookup.report.id}
      scope={scope}
      report={lookup.report}
      fresh={lookup.fresh}
      address={address}
    />
  );
}
