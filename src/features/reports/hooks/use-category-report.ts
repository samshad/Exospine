import { chartText, useFormatting } from '@/components/domain';
import { periodFromParam } from '@/components/domain/period/period-param';
import { useBooks, useCategories } from '@/db';
import { useCategoryReportGroups, useFirstPostedOn } from '@/db/reports';
import {
  ALL_BOOKS_SCOPE,
  type BenchmarkRow,
  benchmarkRows,
  type BookScope,
  type CategoryId,
  categoryCurrencies,
  categoryMonthSums,
  parseCategoryId,
} from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import type { PageAddress } from '@/shared/lib/modal-route';
import { useState } from 'react';

import { categoryDetail } from '../model/category-detail';
import {
  categoryEntriesHref,
  type CategorySession,
  categoryWindow,
  chosenCurrency,
} from '../model/category-report-data';
import { type CategoryReportData, categoryView } from '../model/category-view';
import { ledgerMonth, ledgerScope } from '../model/ledger-data';
import { monthNav } from './month-nav';
import { categorySessionStore } from './report-session-storage';
import { useCategoryCsv } from './use-category-csv';
import { useReportPage } from './use-report-page';

/**
 * Container for the Category report: the month's Posted Spending or Income by main Category against its
 * rolling average, in the Book the session holds (else the top bar's). The month lives in `?month=`
 * (written only by the person); with none it follows today across midnight. Hover and focus only
 * highlight a part; the detail card opens on tap, click, Enter or Space and Escape closes it.
 */
export function useCategoryReport(
  topBar: BookScope | undefined,
  address?: PageAddress,
  onTopBarScope?: (scope: BookScope) => void,
) {
  const { today, location, navigate, search, readOnly, session, update } = useReportPage(
    categorySessionStore,
    address,
  );
  const [hovered, setHovered] = useState<string | null>(null);
  const month = ledgerMonth(
    periodFromParam(new URLSearchParams(search).get('month'), 1, today),
    today,
  );
  const books = useBooks();
  const categories = useCategories();
  const scope = ledgerScope(session.scope, topBar ?? ALL_BOOKS_SCOPE, books.data);
  const { kind, lookBack } = session;
  const { from, to } = categoryWindow(month, lookBack);
  const groups = useCategoryReportGroups({ kind, from, to, scope });
  const currency = chosenCurrency(session.currency, groups.data ?? [], kind);
  const currencies = categoryCurrencies(groups.data ?? [], kind);
  const first = useFirstPostedOn(currency === null ? null : { kind, currency, to, scope });
  const base = loadState([groups, categories, books, ...(currency === null ? [] : [first])]);
  const { settings, findCurrency } = useFormatting();
  const info = currency === null ? undefined : findCurrency(currency);

  const ready = base.status === 'ready' && currency !== null && info !== undefined;
  let rows: BenchmarkRow[] = [];
  let view: CategoryReportData['view'] = null;
  let detail: CategoryReportData['detail'] = null;
  if (ready) {
    const { amountText, shortText } = chartText(info, settings);
    const months = categoryMonthSums(groups.data ?? [], categories.data ?? [], kind, currency);
    rows = benchmarkRows({
      months,
      categories: categories.data ?? [],
      kind,
      month,
      lookBack,
      firstPosted: first.data ?? null,
    });
    view = categoryView({
      rows,
      months,
      month,
      kind,
      amountText,
      entriesHref: (id) => categoryEntriesHref(month, currency, id),
    });
    const at = rows.findIndex((row) => row.category.id === session.selected);
    const row = rows[at];
    const item = view.items[at];
    if (row !== undefined && item !== undefined) {
      detail = categoryDetail({
        row,
        item,
        months,
        month,
        lookBack,
        kind,
        amountText,
        shortText,
      });
    }
  }

  const download = useCategoryCsv({
    rows,
    currency: info ?? null,
    picked: currencies.length > 1,
    month,
    kind,
    lookBack,
    scope,
    books: books.data ?? [],
    loading: base.status === 'loading',
  });
  const patch = (change: Partial<CategorySession>) => {
    update((before) => ({ ...before, ...change }));
  };
  const setter =
    <K extends keyof CategorySession>(key: K) =>
    (value: CategorySession[K]) => {
      patch({ [key]: value });
    };
  const select = (id: CategoryId) => {
    if (readOnly) return;
    update((before) => ({ ...before, selected: before.selected === id ? null : id }));
  };
  const nav = monthNav({ today, location, navigate, readOnly }, month);
  const activeKey = hovered ?? detail?.key ?? null;
  const data: CategoryReportData = {
    ...base,
    kind,
    lookBack,
    month,
    books: books.data ?? [],
    scope,
    chart: session.chart,
    empty: base.status === 'ready' && currency === null,
    view,
    activeKey,
    currency,
    currencies,
    selected: detail?.key ?? null,
    detail,
    history: session.history,
    onKind: (next) => {
      patch({ kind: next, selected: null });
    },
    onLookBack: setter('lookBack'),
    onChart: setter('chart'),
    onCurrency: setter('currency'),
    onHistory: setter('history'),
    onActive: (index) => {
      setHovered(index === null ? null : (view?.slices[index]?.key ?? null));
    },
    onSelect: (index) => {
      if (index === null) {
        update((before) => (before.selected === null ? before : { ...before, selected: null }));
        return;
      }
      const slice = view?.slices[index];
      if (slice === undefined || slice.other) return;
      const parsed = parseCategoryId(slice.key);
      if (parsed.ok) select(parsed.value);
    },
    onToggle: (key) => {
      const parsed = parseCategoryId(key);
      if (parsed.ok) select(parsed.value);
    },
    onInspect: () => {
      onTopBarScope?.(scope);
    },
    download,
    ...nav,
    switchBook: (next) => {
      update((before) => ({ ...before, scope: next }));
    },
  };
  return data;
}
