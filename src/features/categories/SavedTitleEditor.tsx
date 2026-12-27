import { SavedTitleEditorView } from './components/SavedTitleEditorView';
import { useSavedTitleEditor } from './hooks/use-saved-title-editor';

/** Route-level editor: calls the Container hook and hands its result to the View. */
export function SavedTitleEditor({
  onClose,
  savedTitleId,
}: {
  onClose: () => void;
  savedTitleId?: string;
}) {
  return <SavedTitleEditorView data={useSavedTitleEditor(onClose, savedTitleId)} />;
}
