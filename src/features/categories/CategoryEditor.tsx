import { CategoryEditorView } from './components/CategoryEditorView';
import { useCategoryEditor } from './hooks/use-category-editor';

/** Route-level editor: calls the Container hook and hands its result to the View. */
export function CategoryEditor({
  onClose,
  categoryId,
  parentId,
}: {
  onClose: () => void;
  categoryId?: string;
  parentId?: string;
}) {
  return <CategoryEditorView data={useCategoryEditor(onClose, categoryId, parentId)} />;
}
