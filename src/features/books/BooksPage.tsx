import { BooksView } from './components/BooksView';
import { useBooksPage } from './hooks/use-books-page';

/** Route container for `/settings/books`. */
export function BooksPage() {
  return <BooksView page={useBooksPage()} />;
}
