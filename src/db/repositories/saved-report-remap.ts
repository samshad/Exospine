import {
  customReportStateJson,
  parseCustomReportStateText,
  remapReportState,
  type ReportRemap,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { getDevicePreference, setDevicePreferenceStatement } from './device-preferences-repository';
import { listSavedReports, updateSavedReportStateStatement } from './saved-reports-repository';
import type { SqlFragment } from './sql-fragment';

/**
 * The guard "the remembered Custom Report is what it is now", also when there is none. A merge
 * reads it BEFORE the rows, so a view changed after its plan holds it back instead of being
 * overwritten.
 */
export async function customReportUnchanged(client: ReadClient): Promise<SqlFragment> {
  return {
    sql: `(SELECT value FROM device_preferences WHERE key = 'customReportLast') IS ?`,
    params: [await getDevicePreference(client, 'customReportLast')],
  };
}

/**
 * What a merge or Level move writes to the live Saved Reports and the remembered unsaved Custom
 * Report on this Device, so both follow the records (stories 119, 120, D25). A report the
 * remap leaves alone writes nothing. Recently Deleted Saved Reports are rewritten with the other
 * bin items by the caller.
 */
export async function savedReportRemapStatements(
  client: ReadClient,
  remap: ReportRemap,
  now: UtcMillis,
): Promise<Statement[]> {
  const live = (await listSavedReports(client)).flatMap((report) => {
    const state = remapReportState(report.state, remap);
    return state === report.state ? [] : [updateSavedReportStateStatement(report.id, state, now)];
  });
  const last = parseCustomReportStateText(await getDevicePreference(client, 'customReportLast'));
  const remembered = last === null ? last : remapReportState(last, remap);
  return remembered === null || remembered === last
    ? live
    : [
        ...live,
        setDevicePreferenceStatement('customReportLast', customReportStateJson(remembered)),
      ];
}
