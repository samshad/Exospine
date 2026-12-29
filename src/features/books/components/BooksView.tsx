import { ArchivedRowList, LoadError, SettingsPageHeader } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { BOOKS_TEXT, HOME_AND_BUSINESS_BOOKS_TEXT } from '@/shared/lib/common-texts';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

import { EMPTY_TEXT, LOAD_FAILED_LIST_TEXT } from '../model/book-messages';
import type { BooksPageData } from '../model/books-page-data';
import { BookRow } from './BookRow';

/** Manage Books: Home first, then business Books, then a collapsed Archived section. */
export function BooksView({ page }: { page: BooksPageData }) {
  const location = useLocation();
  const { home, active, archived } = page.list;
  return (
    <section className="flex flex-col gap-6">
      <SettingsPageHeader
        title={BOOKS_TEXT}
        subtitle={HOME_AND_BUSINESS_BOOKS_TEXT}
        actions={
          <Button asChild>
            <Link to="/settings/books/new" state={modalState(location)}>
              New Book
            </Link>
          </Button>
        }
      />
      {page.status === 'error' && (
        <LoadError message={LOAD_FAILED_LIST_TEXT} onRetry={page.retry} />
      )}
      {page.status === 'ready' && (
        <>
          <ul className="flex flex-col gap-1">
            {home !== null && (
              <li>
                <BookRow book={home} />
              </li>
            )}
            {active.map((book) => (
              <li key={book.id}>
                <BookRow book={book} />
              </li>
            ))}
          </ul>
          {active.length === 0 && archived.length === 0 && (
            <p className="text-sm text-muted-foreground">{EMPTY_TEXT}</p>
          )}
          <ArchivedRowList items={archived} renderRow={(book) => <BookRow book={book} />} />
        </>
      )}
    </section>
  );
}
