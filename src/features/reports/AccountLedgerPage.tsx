import { useParams } from 'react-router';

import { AccountLedger } from './AccountLedger';

/** Route container for `/reports/ledger/:accountId`. */
export function AccountLedgerPage() {
  const { accountId } = useParams();
  return <AccountLedger accountId={accountId ?? ''} />;
}
