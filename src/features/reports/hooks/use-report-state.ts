import { useDeviceToday, useFormatting } from '@/components/domain';
import { sessionInMarks } from '@/components/domain/session-in-marks';
import { useDevicePreference, useSetDevicePreference } from '@/db';
import {
  type BookScope,
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  type ReportFilter,
  type ReportViewSettings,
  type SavedReport,
  sameReportState,
  stampBounds,
} from '@/domain';
import { usePageHistoryKey } from '@/shared/hooks/use-page-history-key';
import { historySession } from '@/shared/lib/history-session';
import type { PageAddress } from '@/shared/lib/modal-route';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import {
  EMPTY_CUSTOM_REPORT_SESSION,
  isCustomReportSession,
  isEmptyCustomReportSession,
  isStaleNoticeState,
  sessionView,
  STALE_NOTICE_STATE,
  startingState,
  typedOf,
  withBase,
} from '../model/custom-report-data';
import { stateTextInMarks } from '../model/kept-report';
import { REPORT_QUERY_KEYS, reportFromSearch, reportQuery, reportViewOf } from './report-param';
import { useHeldSession } from './use-held-session';

/** The typed parts (search, bounds, rate text) of the report under one history entry. */
const customReportSessionStore = historySession({
  prefix: 'reports-custom:',
  isValue: isCustomReportSession,
  empty: EMPTY_CUSTOM_REPORT_SESSION,
  isEmpty: isEmptyCustomReportSession,
});

export interface ReportState {
  /** False until the Device's last report is read (a new report starts from it); a Saved Report: true. */
  readonly ready: boolean;
  readonly filter: ReportFilter;
  readonly view: ReportViewSettings;
  /** Every change goes through here: the address, the tab session, and the Device memory if unsaved. */
  readonly change: (filter: ReportFilter, view: ReportViewSettings) => void;
  /** A change to the view or its settings: the address `view`, the tab session, and the Device memory if unsaved (rule 10). */
  readonly changeView: (next: ReportViewSettings) => void;
  /** The controls work: the start is written and nothing is open behind a dialog (rule 8). */
  readonly editable: boolean;
  /** Back or Reload opened the saved version because its stored row changed (D46). */
  readonly staleNotice: boolean;
  /** Revert: the saved state back in the address and session; it becomes the new base (rule 9). */
  readonly revert: (saved: SavedReport) => void;
  /** After Save Changes: the saved state is the base the next edits start from (rule 9). */
  readonly markSaved: (state: CustomReportState) => void;
}

/**
 * The Custom Report's state (ADR 0018, D14, D20): ids, choices and dates in the address, the typed
 * parts in the tab session, and the last report on this Device. A new report (an address with no
 * period) starts from the last one with its Books from the top bar, then ignores the top bar. A Saved
 * Report (`saved` given, rule 6) starts from its own row instead, Books and view settings included,
 * whatever the top bar says; its edits go to the address and tab session only, never to the Device's
 * last report. Behind an Entry editor the page only reads: nothing is written.
 */
export function useReportState(
  scope: BookScope,
  cycleStartDay: number,
  address?: PageAddress,
  saved?: SavedReport,
  savedFresh = true,
): ReportState {
  const today = useDeviceToday();
  const [, setParams] = useSearchParams();
  const { key, search, readOnly } = usePageHistoryKey(address);
  const session = useHeldSession(customReportSessionStore, key, readOnly);
  // What is kept comes out in today's marks (ADR 0047): the reader here, only the stamp on what is typed.
  const { marks, olderMarks, ready: marksReady } = useFormatting();
  const typed = useMemo(
    () => sessionInMarks(session.value, marks, olderMarks),
    [session.value, marks, olderMarks],
  );
  const last = useDevicePreference('customReportLast');
  const setPreference = useSetDevicePreference();
  const isSaved = saved !== undefined;
  // A Saved Report starts from its own row (its Books too) and never uses the Device memory (rule 6).
  const remembered = useMemo(
    () => (isSaved ? null : stateTextInMarks(last.data, marks, olderMarks)),
    [isSaved, last.data, marks, olderMarks],
  );
  const savedState = saved?.state;
  // The top bar Book a new report's start was written with, held until the page draws from its new
  // address: a Book picked in between comes after the start, so it must not write the start again.
  const [heldScope, setHeldScope] = useState<BookScope | null>(null);
  const startScope = heldScope ?? scope;
  const starting = useMemo(
    () =>
      savedState === undefined
        ? startingState(remembered, startScope)
        : { filter: savedState.filter, view: savedState.view },
    [savedState, remembered, startScope],
  );
  const heldFilter = reportFromSearch(search, typed, { cycleStartDay, today });
  // A Saved Report draws its cached row at once; only the start write waits for a fresh one (B6).
  const ready = isSaved || !last.isPending;
  // Until the settings are read, today's marks are not known: nothing is typed or written before.
  const startReady = ready && marksReady && (!isSaved || savedFresh);
  const editable = startReady && !readOnly;

  // The stored text of the Saved Report: what this entry's edits start from (rule 9).
  const rowText = savedState === undefined ? null : customReportStateJson(savedState);
  const baseText = session.value.base ?? null;
  // Opening a Saved Report whose row is no longer what this tab's edits started from shows the saved
  // version (D46). Checked once, when the fresh row first reads, never later (a Save Changes moves it).
  // The reset draws the saved version until its new address and its session part have both landed,
  // so the old address (a merged-away id) never draws and never takes a change.
  const location = useLocation();
  const [check, setCheck] = useState<{ phase: 'open' | 'reset' | 'done'; key: string }>(() => ({
    phase: 'open',
    key: location.key,
  }));
  const base = useMemo(
    () => stateTextInMarks(baseText, marks, olderMarks),
    [baseText, marks, olderMarks],
  );
  const baseIsRow = base !== null && savedState !== undefined && sameReportState(base, savedState);
  const changed =
    savedState !== undefined && heldFilter !== null && baseText !== null && !baseIsRow;
  if (check.phase === 'open' && editable) {
    setCheck({ phase: changed ? 'reset' : 'done', key: location.key });
  }
  if (check.phase === 'reset' && location.key !== check.key && baseIsRow) {
    setCheck({ phase: 'done', key: location.key });
  }
  // A Saved Report opened on a row a write invalidated (a merge, move, restore, any Saved Report write)
  // draws nothing until the fresh row reads: the cached row could name a merged-away Account (D46).
  // Only the opening waits, and a fresh row never does (behind an Entry editor the phase stays
  // `open`, so freshness must end it).
  const waiting = isSaved && !savedFresh && check.phase === 'open';
  const stale = check.phase === 'reset' || (check.phase === 'open' && editable && changed);
  const held = stale ? null : heldFilter;
  const staleNotice = !readOnly && isStaleNoticeState(location.state);

  const writeAddress = useCallback(
    (filter: ReportFilter, view: ReportViewSettings['view'], notice = false) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const name of REPORT_QUERY_KEYS) next.delete(name);
          for (const [name, value] of reportQuery(filter, view)) {
            if (value !== null) next.set(name, value);
          }
          return next;
        },
        notice ? { replace: true, state: STALE_NOTICE_STATE } : { replace: true },
      );
    },
    [setParams],
  );

  // A new report, or a stale Saved Report, writes its starting state to the address once, in place.
  const needsStart = held === null;
  // The controls stay shut until the start address is drawn: a change made before it would land under
  // the entry the start write replaces, and the session read back for it would drop the change.
  const canEdit = editable && !needsStart;
  const startsNew = needsStart && !isSaved;
  if (startsNew && editable && heldScope === null) setHeldScope(scope);
  if (!startsNew && heldScope !== null) setHeldScope(null);
  const { update } = session;
  useEffect(() => {
    if (readOnly || !startReady || !needsStart) return;
    writeAddress(starting.filter, starting.view.view, stale);
    // An unsaved report keeps its own starting view settings in the session, so Back and Reload do not
    // read a later report's from the Device memory; a Saved Report keeps null (the D46 reset and Revert read its row).
    update(() => withBase(typedOf(starting.filter), rowText, isSaved ? null : starting.view));
  }, [readOnly, startReady, needsStart, stale, starting, rowText, isSaved, writeAddress, update]);

  const keepBase = (filter: ReportFilter) => {
    update((before) => withBase(typedOf(filter), before.base ?? null, sessionView(before)));
  };
  const revert = (report: SavedReport) => {
    if (!editable) return;
    writeAddress(report.state.filter, report.state.view.view);
    update(() =>
      withBase(
        typedOf(report.state.filter),
        customReportStateJson(report.state),
        report.state.view,
      ),
    );
  };
  const markSaved = (state: CustomReportState) => {
    update((before) => ({
      ...sessionInMarks(before, marks, olderMarks),
      base: customReportStateJson(state),
    }));
  };

  // The Device memory of the unsaved report; a Saved Report never writes it (rule 10).
  const remember = (filter: ReportFilter, view: ReportViewSettings) => {
    if (isSaved) return;
    setPreference.mutate({
      key: 'customReportLast',
      value: customReportStateJson({ version: CUSTOM_REPORT_STATE_VERSION, filter, view }),
    });
  };
  const change = (next: ReportFilter, view: ReportViewSettings) => {
    // A change made from a stale Saved Report row would keep its old ids in the address (B6).
    if (!canEdit) return;
    const filter = stampBounds(next, marks);
    writeAddress(filter, view.view);
    keepBase(filter);
    remember(filter, view);
  };

  // Group by, Then by, Compare and Trend live in the tab session (rule 10): session, saved row or the
  // Device's last report, then the defaults. The address keeps only `view`.
  const viewSettings =
    sessionView(session.value) ?? savedState?.view ?? remembered?.view ?? DEFAULT_VIEW_SETTINGS;
  const shown = stampBounds(held ?? starting.filter, marks);
  const changeView = (next: ReportViewSettings) => {
    if (!canEdit) return;
    writeAddress(shown, next.view);
    update((before) => ({ ...sessionInMarks(before, marks, olderMarks), view: next }));
    remember(shown, next);
  };
  return {
    ready: ready && !waiting,
    filter: shown,
    view: held === null ? starting.view : { ...viewSettings, view: reportViewOf(search) },
    change,
    changeView,
    editable: canEdit,
    staleNotice,
    revert,
    markSaved,
  };
}
