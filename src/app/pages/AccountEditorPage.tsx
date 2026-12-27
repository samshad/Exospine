import { AccountEditor } from '@/features/accounts';
import { useParams } from 'react-router';

import { ModalEditorPage } from './ModalEditorPage';

/** The Account editor dialog over the page the user was on. */
export function AccountEditorPage() {
  const { accountId } = useParams();
  return (
    <ModalEditorPage
      fallback="/accounts"
      render={(onClose) => (
        <AccountEditor onClose={onClose} {...(accountId === undefined ? {} : { accountId })} />
      )}
    />
  );
}
