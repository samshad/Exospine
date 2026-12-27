import { EditorDialog } from '@/components/domain';
import { useRef } from 'react';

import type { BookEditorData } from '../model/book-editor-data';
import { DISCARD_TEXT, LOAD_FAILED_TEXT } from '../model/book-messages';
import { BookEditorFields } from './BookEditorFields';

/** The "New Book" or "Edit Book" dialog. */
export function BookEditorView({ data }: { data: BookEditorData }) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <EditorDialog
      title={data.title}
      loadFailed={data.loadFailed ? LOAD_FAILED_TEXT : null}
      closeLabel="Back to Books"
      editor={data}
      formRef={formRef}
      fallbackFocus="#book-name"
      discardMessage={DISCARD_TEXT}
    >
      {data.status === 'ready' && <BookEditorFields data={data} />}
    </EditorDialog>
  );
}
