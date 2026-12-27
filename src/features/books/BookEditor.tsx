import { BookEditorView } from './components/BookEditorView';
import { useBookEditor } from './hooks/use-book-editor';

/** Route-level editor: calls the Container hook and hands its result to the View. */
export function BookEditor({ onClose, bookId }: { onClose: () => void; bookId?: string }) {
  return <BookEditorView data={useBookEditor(onClose, bookId)} />;
}
