import type { PageAddress } from '@/shared/lib/modal-route';

import { MonthlyLedgerView } from './components/MonthlyLedgerView';
import { useMonthlyLedger } from './hooks/use-monthly-ledger';

/**
 * One Account's Monthly Ledger, for reconciling against its bank statement: that Account's Entries from
 * every Book. Behind an Entry editor (`address` given) it only reads.
 */
export function AccountLedger({
  accountId,
  address,
}: {
  accountId: string;
  address?: PageAddress;
}) {
  return <MonthlyLedgerView data={useMonthlyLedger(undefined, address, accountId)} />;
}
