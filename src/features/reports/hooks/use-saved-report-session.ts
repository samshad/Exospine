import { useFormatting } from '@/components/domain';
import { useSavedReport } from '@/db';
import {
  type CustomReportState,
  parseSavedReportId,
  type SavedReport,
  sameReportState,
} from '@/domain';
import { type Lookup, readLookup } from '@/shared/lib/load-status';
import { useMemo } from 'react';

import { stateInMarks } from '../model/kept-report';

/** "Edited": the report as it is now (address and tab session) is not the saved one (story 104, B8, B9). */
export const isEditedReport = (saved: SavedReport, current: CustomReportState): boolean =>
  !sameReportState(current, saved.state);

export type SavedReportLookup =
  | Exclude<Lookup<'report', SavedReport>, { status: 'found' }>
  | { status: 'found'; report: SavedReport; fresh: boolean };

/**
 * Finds the Saved Report an address names: the state source `useReportState` starts from (rule 6).
 * Its bounds come out in today's marks (ADR 0047), so everything after it sees one kind of text.
 * A malformed id and a deleted one are both "not found". The read never touches the Device's last report.
 */
export function useSavedReportLookup(rawId: string): SavedReportLookup {
  const parsed = parseSavedReportId(rawId);
  // A malformed id reads a harmless one; the lookup answers "not found" before it is used.
  const raw = useSavedReport(parsed.ok ? parsed.value : ('' as SavedReport['id']));
  const read = readLookup(raw);
  const { marks, olderMarks } = useFormatting();
  const stored = raw.data;
  // One object until the row or the format changes: the page's start effect depends on it.
  const report = useMemo(() => {
    if (stored === undefined || stored === null) return null;
    return { ...stored, state: stateInMarks(stored.state, marks, olderMarks) };
  }, [stored, marks, olderMarks]);
  if (!parsed.ok) return { status: 'not-found' };
  if (read.status !== 'read') return read;
  // The cached row draws at once; `fresh` is false only while a row a write invalidated (a merge, move, restore) is read again (B6).
  const fresh = !raw.invalidated;
  return report === null ? { status: 'not-found' } : { status: 'found', report, fresh };
}
