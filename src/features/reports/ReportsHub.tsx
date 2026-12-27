import { LoadError } from '@/components/domain';
import type { BookScope, FilingSlot } from '@/domain';
import type { PageAddress } from '@/shared/lib/modal-route';
import { type ReactNode, useState } from 'react';
import {
  Navigate,
  NavigationType,
  useLocation,
  useNavigate,
  useNavigationType,
} from 'react-router';

import { AccountYear } from './AccountYear';
import { CategoryReport } from './CategoryReport';
import { ReportsHubView } from './components/ReportsHubView';
import { TaxOffPanel } from './components/TaxOffPanel';
import { carryReportSessions } from './hooks/report-session-storage';
import { useHubSavedReports } from './hooks/use-saved-reports-list';
import { useTaxEnabled, useTurnOnTax } from './hooks/use-turn-on-tax';
import { MonthlyLedger } from './MonthlyLedger';
import {
  REPORT_TABS,
  type ReportTab,
  reportTabOf,
  reportTabPath,
  shownReportTabs,
  TAX_REPORT_ERROR_TEXT,
} from './model/report-texts';
import { TaxReport } from './TaxReport';

interface ReportsHubProps {
  scope: BookScope;
  address?: PageAddress;
  /** The tab behind a dialog (the dialog's own address is not the page's); else the address decides. */
  tab?: ReportTab;
  /** Sets the top bar's Book (a report's "Open ↗" shows the Entries of its own Book). */
  onTopBarScope?: (scope: BookScope) => void;
  /** The Tax Report's filing section, which the page passes in from the tax feature. */
  filingSection?: (slot: FilingSlot) => ReactNode;
}

/** The old history key a tab tap leaves in the navigation state, so the new tab starts from the same picks. */
function carriedFrom(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('carryFrom' in state)) return null;
  return typeof state.carryFrom === 'string' ? state.carryFrom : null;
}

type TabQueries = Partial<Record<ReportTab, string>>;

/** Each tab's last address query (its Account, year or month picks), kept in the navigation state. */
function tabQueries(state: unknown): TabQueries {
  if (typeof state !== 'object' || state === null || !('tabQueries' in state)) return {};
  const saved = state.tabQueries;
  if (typeof saved !== 'object' || saved === null) return {};
  const queries: TabQueries = {};
  for (const [tab, query] of Object.entries(saved)) {
    const known = REPORT_TABS.find((entry) => entry.value === tab);
    if (known !== undefined && typeof query === 'string' && query.startsWith('?')) {
      queries[known.value] = query;
    }
  }
  return queries;
}

/**
 * Route-level Reports hub: the header and tab row, with the chosen tab's report below. A tab tap
 * replaces the entry (the tabs are views of one page, so Back leaves Reports) and carries every
 * report's saved part to the new entry before the panel reads it. The Tax tab is there only while
 * Tax is on; its address opened while Tax is off offers to turn it on, and Tax turned off while the
 * tab is open goes to the Monthly Ledger.
 */
export function ReportsHub({ scope, address, tab, onTopBarScope, filingSection }: ReportsHubProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const navigation = useNavigationType();
  const chosen = tab ?? reportTabOf(location.pathname);
  const from = carriedFrom(location.state);
  const [carried, setCarried] = useState<string | null>(null);
  if (
    address === undefined &&
    from !== null &&
    navigation === NavigationType.Replace &&
    carried !== location.key
  ) {
    carryReportSessions(from, location.key);
    setCarried(location.key);
  }
  const shown = address === undefined ? undefined : { address };
  const saved = useHubSavedReports();
  const tax = useTaxEnabled();
  const turnOnTax = useTurnOnTax();
  const failed = tax.data === undefined && tax.isError;
  const tabs = tax.data === undefined && !failed ? null : shownReportTabs(tax.data === true);
  // Whether the open Tax tab has had Tax on, which tells "turned off meanwhile" from "opened off".
  const [sawTaxOn, setSawTaxOn] = useState(false);
  const hadTax = chosen === 'tax' && (sawTaxOn || tax.data === true);
  if (hadTax !== sawTaxOn) setSawTaxOn(hadTax);
  // Behind a dialog the address is the dialog's, so nothing moves.
  if (hadTax && tax.data === false && address === undefined) {
    const to = {
      pathname: reportTabPath('monthly-ledger'),
      search: tabQueries(location.state)['monthly-ledger'] ?? '',
    };
    return <Navigate to={to} state={location.state as unknown} replace />;
  }
  const taxPanel = () => {
    if (failed) {
      return <LoadError message={TAX_REPORT_ERROR_TEXT} onRetry={() => void tax.refetch()} />;
    }
    if (tax.data === undefined) return null;
    return tax.data ? (
      <TaxReport scope={scope} {...shown} filingSection={filingSection} />
    ) : (
      <TaxOffPanel onTurnOn={turnOnTax} />
    );
  };
  return (
    <ReportsHubView
      saved={saved}
      tabs={tabs}
      tab={chosen}
      onTab={(next) => {
        if (address !== undefined || next === chosen) return;
        const queries = { ...tabQueries(location.state), [chosen]: location.search };
        void navigate(`${reportTabPath(next)}${queries[next] ?? ''}`, {
          replace: true,
          state: { carryFrom: location.key, tabQueries: queries },
        });
      }}
      panel={
        chosen === 'tax' ? (
          taxPanel()
        ) : chosen === 'account-year' ? (
          <AccountYear standalone={false} {...shown} />
        ) : chosen === 'category' ? (
          <CategoryReport scope={scope} onTopBarScope={onTopBarScope} {...shown} />
        ) : (
          <MonthlyLedger scope={scope} {...shown} />
        )
      }
    />
  );
}
