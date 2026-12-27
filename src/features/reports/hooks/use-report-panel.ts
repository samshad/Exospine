import { useFormatting } from '@/components/domain';
import { useDevicePreference, useSetDevicePreference } from '@/db';
import { boundsInMarks, type ReportFilter } from '@/domain';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { TYPING_DELAY_MS } from '@/shared/lib/typing-delay';
import { useCallback, useMemo, useState } from 'react';

import type { ReportGroup } from '../model/report-types';

/**
 * The Filters panel's state: the side panel's open switch (remembered on this Device), the phone
 * sheet's, and the filter the reads use. Search, bounds and rate text reach the reads only after
 * the typing pause; everything else at once (story 46). Behind an Entry editor nothing opens.
 */
export function useReportPanel(input: { filter: ReportFilter; wide: boolean; readOnly: boolean }) {
  const { filter, wide, readOnly } = input;
  const stored = useDevicePreference('customReportPanel');
  const setStored = useSetDevicePreference();
  const [sheet, setSheet] = useState(false);
  const [focusGroup, setFocusGroup] = useState<ReportGroup | null>(null);
  const panelOpen = stored.data !== 'closed';
  const rateText = filter.tax.kind === 'rate' ? filter.tax.rateText : '';
  const [search] = useDebouncedValue(filter.search, TYPING_DELAY_MS);
  const [minAmount] = useDebouncedValue(filter.minAmount, TYPING_DELAY_MS);
  const [maxAmount] = useDebouncedValue(filter.maxAmount, TYPING_DELAY_MS);
  // The marks wait with the bounds and the rate, then the reader brings all to the marks of today (ADR 0047).
  const [typedMarks] = useDebouncedValue(filter.typedMarks, TYPING_DELAY_MS);
  const { marks, olderMarks } = useFormatting();
  const [settledRate] = useDebouncedValue(rateText, TYPING_DELAY_MS);
  const readFilter = useMemo<ReportFilter>(() => {
    const tax: ReportFilter['tax'] =
      filter.tax.kind === 'rate' ? { kind: 'rate', rateText: settledRate } : filter.tax;
    const settled = { ...filter, search, minAmount, maxAmount, tax, typedMarks };
    return boundsInMarks(settled, marks, olderMarks);
  }, [filter, search, minAmount, maxAmount, typedMarks, marks, olderMarks, settledRate]);

  return {
    pending: stored.isPending,
    panelOpen,
    sheetOpen: sheet && !wide && !readOnly,
    readFilter,
    onSheetOpenChange: setSheet,
    /** "Filters": the side panel's switch on a wide screen, the sheet on a phone. */
    onToggle: () => {
      if (readOnly) return;
      if (wide)
        setStored.mutate({ key: 'customReportPanel', value: panelOpen ? 'closed' : 'open' });
      else setSheet(true);
    },
    focusGroup,
    onFocused: useCallback(() => {
      setFocusGroup(null);
    }, []),
    /** A chip tap: open the panel (or the sheet) and move focus to the chip's group. */
    onOpenGroup: (group: ReportGroup) => {
      if (readOnly) return;
      if (wide) {
        if (!panelOpen) setStored.mutate({ key: 'customReportPanel', value: 'open' });
      } else setSheet(true);
      setFocusGroup(group);
    },
  };
}
