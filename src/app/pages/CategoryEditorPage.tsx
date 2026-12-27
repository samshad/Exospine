import { CategoryEditor } from '@/features/categories';
import { useParams, useSearchParams } from 'react-router';

import { ModalEditorPage } from './ModalEditorPage';

/** The Category editor dialog over the page the user was on. */
export function CategoryEditorPage() {
  const { categoryId } = useParams();
  const [search] = useSearchParams();
  const parentId = search.get('parent');
  return (
    <ModalEditorPage
      fallback="/settings/categories"
      render={(onClose) => (
        <CategoryEditor
          key={`${categoryId ?? 'new'}:${parentId ?? ''}`}
          onClose={onClose}
          {...(categoryId === undefined ? {} : { categoryId })}
          {...(parentId === null ? {} : { parentId })}
        />
      )}
    />
  );
}
