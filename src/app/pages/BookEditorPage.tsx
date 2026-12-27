import { BookEditor } from '@/features/books';
import { useParams } from 'react-router';

import { ModalEditorPage } from './ModalEditorPage';

/** The Book editor dialog over the page the user was on. */
export function BookEditorPage() {
  const { bookId } = useParams();
  return (
    <ModalEditorPage
      fallback="/settings/books"
      render={(onClose) => (
        <BookEditor
          key={bookId ?? 'new'}
          onClose={onClose}
          {...(bookId === undefined ? {} : { bookId })}
        />
      )}
    />
  );
}
