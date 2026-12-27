// jscpd:ignore-start -- L8 dialog body wiring, like CloseAccountDialog
import type { Account } from '@/domain';

import { CorrectBalanceView } from './components/CorrectBalanceView';
import { useCorrectBalanceDialog } from './hooks/use-correct-balance-dialog';

function CorrectBalanceBody(props: { account: Account; onClose: () => void }) {
  const data = useCorrectBalanceDialog(props.account, props.onClose);
  return data === null ? null : <CorrectBalanceView data={data} />;
  // jscpd:ignore-end
}

/** Opens "Correct balance" over the details; a fresh dialog every time. */
export function CorrectBalanceDialog(props: {
  account: Account;
  open: boolean;
  onClose: () => void;
}) {
  if (!props.open) return null;
  return <CorrectBalanceBody account={props.account} onClose={props.onClose} />;
}
