import { EditorDialog } from '@/components/domain';
import { useRef } from 'react';

import type { LoanEditorData } from '../model/loan-editor';
import { DISCARD_TEXT, OPEN_FAILED_TEXT } from '../model/loan-messages';
import { LoanEditorFields } from './LoanEditorFields';

/** The "New loan" or "Edit loan" dialog. */
export function LoanEditorView({ data }: { data: LoanEditorData }) {
  const formRef = useRef<HTMLFormElement>(null);
  const failure = data.loadFailed ? OPEN_FAILED_TEXT : null;
  const body = data.status === 'ready' ? <LoanEditorFields data={data} /> : null;
  return (
    <EditorDialog
      editor={data}
      formRef={formRef}
      discardMessage={DISCARD_TEXT}
      saveBlocked={data.invalid}
      fallbackFocus="#loan-name"
      loadFailed={failure}
      closeLabel="Close"
      title={data.title}
    >
      {body}
    </EditorDialog>
  );
}
