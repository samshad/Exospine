import type { BookScope } from '@/domain';
import type { PageAddress } from '@/shared/lib/modal-route';

import { useMonthlyLedger } from './hooks/use-monthly-ledger';
import { MonthlyLedgerView } from './components/MonthlyLedgerView';

/** The Monthly Ledger tab of the Reports hub. Behind an Entry editor (`address` given) it only reads. */
export function MonthlyLedger({ scope, address }: { scope: BookScope; address?: PageAddress }) {
  return <MonthlyLedgerView data={useMonthlyLedger(scope, address)} />;
}
