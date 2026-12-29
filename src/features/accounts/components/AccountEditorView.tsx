import { EditorDialog } from '@/components/domain';
import { useEffect, useRef } from 'react';

import type { AccountEditorData, FocusRequest } from '../model/account-editor-data';
import { ACCOUNT_INFO_TEXT, EDIT_ACCOUNT_TEXT } from '../model/account-messages';
import { AccountEditorFields } from './AccountEditorFields';
import { DuplicateDialog } from './DuplicateDialog';

const FOCUS_TARGET: Record<FocusRequest['field'], string> = {
  name: '#account-name',
  last4: '#account-last4',
  balance: '#account-balance',
  asOf: '[aria-label="Pick a date"]',
};

const TITLES = { new: 'Add account', edit: EDIT_ACCOUNT_TEXT, info: ACCOUNT_INFO_TEXT } as const;

/** The "Add account", "Edit account" or "Account info" dialog. */
export function AccountEditorView({ data }: { data: AccountEditorData }) {
  const formRef = useRef<HTMLFormElement>(null);
  const { focusRequest } = data;

  useEffect(() => {
    if (focusRequest)
      formRef.current?.querySelector<HTMLElement>(FOCUS_TARGET[focusRequest.field])?.focus();
  }, [focusRequest]);

  return (
    <EditorDialog
      title={TITLES[data.mode]}
      loadFailed={data.loadFailed ? 'Could not open the account.' : null}
      closeLabel="Close"
      readOnly={data.mode === 'info'}
      editor={data}
      formRef={formRef}
      fallbackFocus="#account-name"
      discardMessage="You have unsaved changes in this account."
      extra={<DuplicateDialog duplicate={data.duplicate} />}
    >
      {data.status === 'ready' && <AccountEditorFields data={data} />}
    </EditorDialog>
  );
}
