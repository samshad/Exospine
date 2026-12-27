import { SavedTitleEditor } from '@/features/categories';
import { useParams } from 'react-router';

import { ModalEditorPage } from './ModalEditorPage';

/** The Saved Title editor dialog over the page the user was on. */
export function SavedTitleEditorPage() {
  const { savedTitleId } = useParams();
  return (
    <ModalEditorPage
      fallback="/settings/saved-titles"
      render={(onClose) => (
        <SavedTitleEditor
          key={savedTitleId ?? 'new'}
          onClose={onClose}
          {...(savedTitleId === undefined ? {} : { savedTitleId })}
        />
      )}
    />
  );
}
