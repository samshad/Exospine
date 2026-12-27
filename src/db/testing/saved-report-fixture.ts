import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  parseCustomReportStateText,
  type ReportFilter,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { getBinItem } from '../repositories/recently-deleted-repository';
import { deleteSavedReportStatements } from '../repositories/saved-report-delete-repository';
import {
  createSavedReportStatements,
  getSavedReport,
} from '../repositories/saved-reports-repository';

export const reportStateOf = (filter: Partial<ReportFilter>): CustomReportState => ({
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: { ...EMPTY_REPORT_FILTER, ...filter },
  view: { ...DEFAULT_VIEW_SETTINGS, groupBy: 'account' },
});

const reportOf = (id: string, filter: Partial<ReportFilter>): SavedReport => ({
  id: id as SavedReportId,
  name: id,
  state: reportStateOf(filter),
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
});

/**
 * One Saved Report row ("live"), one in Recently Deleted ("bin") and the remembered unsaved
 * Custom Report, all holding the same `filter`, for a merge or Level move test.
 */
export async function seedReportsWith(
  write: (statements: Statement[]) => Promise<unknown>,
  filter: Partial<ReportFilter>,
): Promise<void> {
  const binned = reportOf('bin', filter);
  await write(createSavedReportStatements(binned, utcMillis(100)));
  await write(deleteSavedReportStatements(binned, utcMillis(200), 'g-bin'));
  await write(createSavedReportStatements(reportOf('live', filter), utcMillis(300)));
  await write([
    setDevicePreferenceStatement('customReportLast', customReportStateJson(reportStateOf(filter))),
  ]);
}

/** The filters the three places hold now. */
export async function seededFilters(
  client: ReadClient,
): Promise<{ live: ReportFilter; bin: ReportFilter; last: ReportFilter }> {
  const live = await getSavedReport(client, 'live' as SavedReportId);
  const item = await getBinItem(client, 'g-bin:bin');
  const last = parseCustomReportStateText(await getDevicePreference(client, 'customReportLast'));
  if (live === null || item?.payload.type !== 'saved-report' || last === null) {
    throw new Error('seeded reports missing');
  }
  return { live: live.state.filter, bin: item.payload.report.state.filter, last: last.filter };
}
