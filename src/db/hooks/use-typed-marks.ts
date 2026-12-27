import {
  DEFAULT_FORMATTING_SETTINGS,
  type EntryFilter,
  hasBound,
  type NumberMarks,
  resolveNumberMarks,
} from '@/domain';
import { useMemo } from 'react';

import type { ReportNarrowing } from '../repositories/report-narrowing-sql';
import { useFormattingSettings } from './use-formatting-settings';

/**
 * The marks the amounts of a filter are typed in: those of the screen, from the same query as
 * `FormattingProvider`. The database may hold a newer format that the screen does not know yet.
 */
export function useTypedMarks(): NumberMarks {
  const settings = useFormattingSettings().data ?? DEFAULT_FORMATTING_SETTINGS;
  return useMemo(() => resolveNumberMarks(settings), [settings]);
}

/**
 * The end of a filtered read's query key: the marks, where a typed number can depend on them
 * ("50,00" is two amounts under two formats). Every other read keeps its key when they change.
 */
export function typedMarksKey(
  marks: NumberMarks,
  filter: EntryFilter,
  narrowing?: ReportNarrowing,
): readonly NumberMarks[] {
  const typed = hasBound(filter) || /\d/.test(filter.search) || narrowing?.tax.kind === 'rate';
  return typed ? [marks] : [];
}
