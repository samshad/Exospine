import { useParams } from 'react-router';

import { AccountDetails } from './AccountDetails';

/** Route container for `/accounts/:accountId`. */
export function AccountDetailsPage() {
  const { accountId } = useParams();
  return <AccountDetails accountId={accountId ?? ''} />;
}
