import type { Account, TotalAmount } from '@/domain';

import { CloseAccountView } from './components/CloseAccountView';
import { useCloseAccountDialog } from './hooks/use-close-account';

function CloseAccountBody(props: { account: Account; balance: TotalAmount; onClose: () => void }) {
  const data = useCloseAccountDialog(props.account, props.balance, props.onClose);
  return data === null ? null : <CloseAccountView data={data} />;
}

/** Opens the Close confirm over the page; mounted only while an Account is being closed. */
export function CloseAccountDialog(props: {
  account: Account | null;
  balance: TotalAmount;
  onClose: () => void;
}) {
  if (props.account === null) return null;
  return (
    <CloseAccountBody account={props.account} balance={props.balance} onClose={props.onClose} />
  );
}
