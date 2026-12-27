import { ColourDot } from '@/components/domain';
import { argbToCss, type Book } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { cn } from 'cn';
import { Link, useLocation } from 'react-router';

const ROW = 'flex items-center gap-3 rounded-md px-3 py-2';

/** Home is a plain row marked "Built in"; a Business Book is a link to its editor. */
export function BookRow({ book }: { book: Book }) {
  const location = useLocation();
  const dot = <ColourDot colour={book.colour === null ? null : argbToCss(book.colour)} />;
  if (book.isDefault) {
    return (
      <div className={ROW}>
        {dot}
        <span className="min-w-0 font-medium wrap-anywhere">{book.name}</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          Built in
        </span>
      </div>
    );
  }
  return (
    <Link
      to={`/settings/books/${book.id}`}
      state={modalState(location)}
      className={cn(
        ROW,
        'outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
      )}
    >
      {dot}
      <span className="min-w-0 font-medium wrap-anywhere">{book.name}</span>
    </Link>
  );
}
