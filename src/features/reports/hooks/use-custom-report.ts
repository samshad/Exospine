import { useDeviceToday, useFormatting } from '@/components/domain';
import {
  reportNarrowing,
  useAccounts,
  useBooks,
  useCategories,
  useCategoryHelp,
  useCurrenciesInUse,
  useCycleStartDay,
  useFilteredCount,
  useFormattingSettings,
  useSetCycleStartDay,
  useTaxEnabled,
} from '@/db';
import {
  ALL_BOOKS_SCOPE,
  type BookScope,
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_CYCLE_START_DAY,
  type ReportPeriod,
  resolveReportPeriod,
  type SavedReport,
  toEntryFilter,
  withTaxSetting,
} from '@/domain';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { weekStartFor } from '@/shared/lib/first-day-of-week';
import { WIDE_LAYOUT_QUERY } from '@/shared/lib/layout-queries';
import type { PageAddress } from '@/shared/lib/modal-route';

import { clearedFilter, type CustomReportData } from '../model/custom-report-data';
import { CUSTOM_REPORT_TEXT } from '../model/custom-report-texts';
import { normalisedPicks } from '../model/report-panel';
import { chipNames } from './report-results';
import { reportChips } from './report-chips';
import { useCustomReportCsv } from './use-custom-report-csv';
import { useReportPanel } from './use-report-panel';
import { useReportViews } from './use-report-views';
import { useReportState } from './use-report-state';
import { useSavedReportActions } from './use-saved-report-actions';
import { isEditedReport } from './use-saved-report-session';
import { useSaveReport } from './use-save-report';

/**
 * Container for the Custom Report: its state (address, tab session, Device memory), the Cycle start
 * day and week start the period selector needs, the Filters panel and the live count its phone sheet
 * shows. Reads use every Book (archived included) and narrow by the report's own Books and Tax, never
 * the top bar's Book (D20). Nothing shows until the state is read, so no period comes from a default.
 */
export function useCustomReport(
  scope: BookScope,
  address?: PageAddress,
  saved?: SavedReport,
  savedFresh = true,
): { ready: boolean; data: CustomReportData } {
  const cycle = useCycleStartDay();
  const setCycleStartDay = useSetCycleStartDay();
  const formatting = useFormattingSettings();
  const cycleStartDay = cycle.data ?? DEFAULT_CYCLE_START_DAY;
  const state = useReportState(scope, cycleStartDay, address, saved, savedFresh);
  // The stored filter, before the Tax choice is hidden, so a saved Tax setting is kept (story 129).
  const current: CustomReportState = {
    version: CUSTOM_REPORT_STATE_VERSION,
    filter: state.filter,
    view: state.view,
  };
  const tax = useTaxEnabled();
  const save = useSaveReport(current);
  const edited = saved !== undefined && isEditedReport(saved, current);
  const savedActions = useSavedReportActions(
    saved,
    current,
    edited,
    () => {
      if (saved !== undefined) state.revert(saved);
    },
    state.markSaved,
    save,
    tax.data ?? false,
  );
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);
  const panel = useReportPanel({ filter: state.filter, wide, readOnly: address !== undefined });
  const today = useDeviceToday();
  const { marks } = useFormatting();
  const books = useBooks();
  const accounts = useAccounts();
  const categories = useCategories();
  // Behind an Entry editor nothing is read: a mounted read would hold up its save. The page does not
  // wait for it either, or it would go blank on every return; until it is there, nothing is hidden.
  const helpRead = useCategoryHelp(today, address === undefined);
  const currencies = useCurrenciesInUse();
  const periodCtx = {
    weekStart: weekStartFor(formatting.data?.firstDayOfWeek ?? -1),
    cycleStartDay,
  };

  const taxOn = tax.data ?? false;
  const effective = withTaxSetting(panel.readFilter, taxOn);
  const resolved = resolveReportPeriod(effective.period, { today, ...periodCtx });
  const entryFilter = toEntryFilter(effective, resolved);
  const narrowing = reportNarrowing(effective, books.data ?? [], marks, taxOn);
  const readable = books.data !== undefined && !tax.isPending;
  const count = useFilteredCount(
    entryFilter,
    ALL_BOOKS_SCOPE,
    panel.sheetOpen && readable,
    narrowing,
  );

  // What the chips and empty lines say: the stored filter, Tax choice hidden while Tax is off.
  const shown = withTaxSetting(state.filter, taxOn);
  const change = (next: typeof state.filter) => {
    state.change(next, state.view);
  };
  const { results, views, csvRows, compareSides } = useReportViews({
    readContext: { effective, resolved, books: books.data ?? [], periodCtx },
    entryFilter,
    narrowing,
    readable,
    today,
    shown,
    settings: state.view,
    taxOn,
    onView: state.changeView,
  });
  const csv = useCustomReportCsv(
    effective,
    entryFilter,
    resolved,
    books.data ?? [],
    narrowing,
    saved?.name ?? null,
    views.shown,
    csvRows,
    compareSides,
    results.status,
  );
  return {
    ready:
      state.ready &&
      !cycle.isPending &&
      !formatting.isPending &&
      !panel.pending &&
      !tax.isPending &&
      !books.isPending,
    data: {
      title: saved?.name ?? CUSTOM_REPORT_TEXT,
      editable: state.editable,
      staleNotice: state.staleNotice,
      save: saved === undefined ? save : null,
      saved: savedActions,
      chips: reportChips(
        { ...shown, books: normalisedPicks(shown.books, books.data ?? []) },
        chipNames(accounts.data ?? [], categories.data ?? [], books.data ?? []),
        marks,
      ),
      results,
      csv,
      focusGroup: panel.focusGroup,
      onOpenGroup: panel.onOpenGroup,
      onFocused: panel.onFocused,
      onRemoveChip: (chip) => {
        if (chip.remove !== null) change(chip.remove(state.filter));
      },
      filter: state.filter,
      views,
      periodCtx,
      wide,
      panelOpen: panel.panelOpen,
      panel: {
        accounts: accounts.data ?? [],
        categories: categories.data ?? [],
        help: helpRead.help,
        books: books.data ?? [],
        currencies: currencies.data ?? [],
        taxOn,
        marks,
        sheetOpen: panel.sheetOpen,
        onSheetOpenChange: panel.onSheetOpenChange,
        count: panel.sheetOpen ? (count.data ?? null) : null,
        onFilter: change,
        onClearAll: () => {
          change(clearedFilter(state.filter, scope, taxOn));
        },
      },
      onPeriod: (period: ReportPeriod) => {
        change({ ...state.filter, period });
      },
      onCycleStartDay: setCycleStartDay.mutateAsync,
      onTogglePanel: panel.onToggle,
    },
  };
}
