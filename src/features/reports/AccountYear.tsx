import type { PageAddress } from '@/shared/lib/modal-route';

import { AccountYearView } from './components/AccountYearView';
import { useAccountYear } from './hooks/use-account-year';

/**
 * One Account's closing balance for each month of a year: the hub's Account Year tab, or the standalone
 * Year ledger page (`standalone`, which adds the header). Behind an Entry editor (`address` given) it only reads.
 */
export function AccountYear({
  accountId,
  standalone,
  address,
}: {
  accountId?: string;
  standalone: boolean;
  address?: PageAddress;
}) {
  return <AccountYearView data={useAccountYear(accountId, address)} standalone={standalone} />;
}
