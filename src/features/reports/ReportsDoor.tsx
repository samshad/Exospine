import { Navigate, useLocation } from 'react-router';

import { useTaxEnabled } from './hooks/use-turn-on-tax';
import { reportTabPath } from './model/report-texts';

/**
 * `/reports` draws no report: it replaces itself with a tab, keeping the query and the navigation
 * state, so Back leaves Reports in one step. A month link opens that month of the Monthly Ledger;
 * without one it is the Tax tab while Tax is on, and the ledger while it is off or unreadable.
 */
export function ReportsDoor() {
  const location = useLocation();
  const tax = useTaxEnabled();
  const hasMonth = new URLSearchParams(location.search).has('month');
  if (!hasMonth && tax.data === undefined && !tax.isError) return null;
  const tab = !hasMonth && tax.data === true ? 'tax' : 'monthly-ledger';
  const to = { pathname: reportTabPath(tab), search: location.search };
  return <Navigate to={to} state={location.state as unknown} replace />;
}
