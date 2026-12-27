import { useParams } from 'react-router';

import { AccountYear } from './AccountYear';

/** Route container for `/accounts/:accountId/year-ledger`. */
export function AccountYearPage() {
  const { accountId } = useParams();
  return <AccountYear accountId={accountId ?? ''} standalone />;
}
