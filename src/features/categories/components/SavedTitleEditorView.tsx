import { DeleteDialog, DeleteAction, EditorDialog } from '@/components/domain';
import { useRef } from 'react';

import type { SavedTitleEditorData } from '../model/saved-title-editor-data';
import {
  DELETE_TITLE_BODY,
  DELETE_TITLE_HEADING,
  EDITOR_DISCARD_TEXT,
  EDITOR_LOAD_FAILED_TEXT,
} from '../model/saved-title-messages';
import { SavedTitleEditorFields } from './SavedTitleEditorFields';

/** The "New Saved Title" or "Edit Saved Title" dialog. */
export function SavedTitleEditorView({ data }: { data: SavedTitleEditorData }) {
  const formRef = useRef<HTMLFormElement>(null);
  const { remove } = data;
  return (
    <EditorDialog
      title={data.title}
      loadFailed={data.loadFailed ? EDITOR_LOAD_FAILED_TEXT : null}
      closeLabel="Back to Saved Titles"
      editor={data}
      formRef={formRef}
      fallbackFocus="#saved-title-pattern"
      discardMessage={EDITOR_DISCARD_TEXT}
      extra={
        // "Delete Title?": a Saved Title has no Recently Deleted copy, so it asks first.
        <DeleteDialog
          open={remove.confirmOpen}
          title={DELETE_TITLE_HEADING}
          message={DELETE_TITLE_BODY}
          busy={remove.busy}
          onClose={remove.closeConfirm}
          actions={[
            { key: 'delete', label: 'Delete', variant: 'destructive', onSelect: remove.run },
          ]}
        />
      }
      footerStart={
        remove.visible ? (
          <DeleteAction disabled={data.saving || data.status !== 'ready'} onDelete={remove.open} />
        ) : undefined
      }
    >
      {data.status === 'ready' && <SavedTitleEditorFields data={data} />}
    </EditorDialog>
  );
}
