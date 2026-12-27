import { chartText, useFormatting } from '@/components/domain';
import { useAccounts, usePreselectedAccountId } from '@/db';
import { useAccountFirstCount, useAccountYearGroups } from '@/db/reports';
import {
  type AccountId,
  accountYearFileName,
  accountYearMonths,
  accountYearOpening,
  accountYearRange,
  accountYearStats,
  type CivilDate,
  civilDateParts,
  compareCivilDates,
  encodeAccountYearCsv,
  hasLaterMovement,
} from '@/domain';
import { downloadCsvOrSay } from '@/shared/lib/download-csv-from';
import { loadState } from '@/shared/lib/load-status';
import type { PageAddress } from '@/shared/lib/modal-route';
import { accountYearLedgerPath } from '@/shared/lib/report-paths';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  type AccountYearData,
  chosenAccount,
  parseYearParam,
  yearChart,
  yearRows,
  yearStatsText,
  yearTooLarge,
} from '../model/account-year-data';
import { laterEntriesText } from '../model/account-year-texts';
import { NOTHING_TO_DOWNLOAD_TEXT } from '../model/report-texts';
import { accountLedgerPath } from './report-links';
import { accountYearSessionStore } from './report-session-storage';
import { useReportPage } from './use-report-page';

const NO_TEXT = { amountText: () => '', shortText: () => '' };

/**
 * Container for Account Year: one Account's closing balance for each month of a year. The Account is
 * the route's (standalone), else `?account=`, else the preselected one; the year is `?year=` else this
 * year, which follows midnight. Address changes are the person's own, replace the entry and never
 * happen behind a dialog. The chart view lives in the page's session (ADR 0018).
 */
export function useAccountYear(
  routeId: string | undefined,
  address?: PageAddress,
): AccountYearData {
  const { today, location, navigate, search, readOnly, session, update } = useReportPage(
    accountYearSessionStore,
    address,
  );
  const params = new URLSearchParams(search);
  const year = parseYearParam(params.get('year'), today);
  const accounts = useAccounts();
  const preselected = usePreselectedAccountId();
  const chosen = chosenAccount({
    routeId,
    queryId: params.get('account'),
    accounts: accounts.data,
    preselected,
  });
  const account = accounts.data?.find((candidate) => candidate.id === chosen.id) ?? null;
  // No end date: the note needs to know of any later Entry, and one read serves every year.
  const groups = useAccountYearGroups(chosen.id, null);
  const firstCount = useAccountFirstCount(chosen.id, today);
  const { settings, findCurrency } = useFormatting();
  const info = account === null ? null : findCurrency(account.currency);
  // With no Account there are no months, so these are never asked for text.
  const format = info === null ? NO_TEXT : chartText(info, settings);

  const list = groups.data ?? [];
  const first = list.reduce<CivilDate | null>(
    (least, group) =>
      least === null || compareCivilDates(group.month, least) < 0 ? group.month : least,
    null,
  );
  const range = accountYearRange(first, today);
  const count = firstCount.data ?? null;
  const months = accountYearMonths({ year, today, groups: list, count });
  const last = months[months.length - 1];
  // The opening is only worked out when there are months to show.
  const stats =
    last === undefined ? null : accountYearStats(months, accountYearOpening(year, list, count));
  const name = account?.name ?? '';
  const rows = yearRows(months, (month) => accountLedgerPath(chosen.id ?? '', month, today));
  const chart = yearChart(months, session.chart, format);

  const [picked, setPicked] = useState<number | null>(null);
  const activeIndex = picked !== null && picked < months.length ? picked : null;

  const go = (pathname: string, next: URLSearchParams) => {
    if (readOnly) return;
    void navigate(
      { pathname, search: `?${next.toString()}` },
      { replace: true, state: location.state as unknown },
    );
  };
  const load = loadState(chosen.id === null ? [accounts] : [accounts, groups, firstCount]);
  return {
    status: chosen.missing ? 'error' : load.status,
    retry: chosen.missing
      ? () => {
          void accounts.refetch();
        }
      : load.retry,
    accounts: accounts.data ?? [],
    account,
    year,
    range,
    noAccounts: accounts.isSuccess && accounts.data.length === 0,
    future: year > civilDateParts(today).year,
    tooLarge: yearTooLarge(months),
    rows,
    stats:
      stats === null || last === undefined || account === null
        ? null
        : yearStatsText(stats, year, name, last.month, format),
    laterNote:
      year === civilDateParts(today).year &&
      last !== undefined &&
      hasLaterMovement(list, last.month)
        ? laterEntriesText(last.month)
        : null,
    chart,
    chartKind: session.chart,
    activeIndex,
    onActive: setPicked,
    onChart: (next) => {
      update((before) => ({ ...before, chart: next }));
    },
    onAccount: (id: AccountId) => {
      if (routeId === undefined) {
        const next = new URLSearchParams(search);
        next.set('account', id);
        go(location.pathname, next);
      } else {
        go(accountYearLedgerPath(id), new URLSearchParams({ year: String(year) }));
      }
    },
    onYear: (next) => {
      const query = new URLSearchParams(routeId === undefined ? search : '');
      query.set('year', String(next));
      go(location.pathname, query);
    },
    download: () => {
      if (load.status === 'loading') return;
      if (account === null || info === null || months.length === 0) {
        toast(NOTHING_TO_DOWNLOAD_TEXT);
        return;
      }
      downloadCsvOrSay(accountYearFileName(account.name, year), encodeAccountYearCsv(months, info));
    },
  };
}
