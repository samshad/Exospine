import {
  BOOK_PLACEHOLDER,
  type Book,
  type BookId,
  isBookPickerShown,
  pickableBooks,
} from '@/domain';

import { SelectItem } from '../ui/select';
import { SelectField } from './SelectField';

const FOLLOW_VALUE = '__follow__';

type BookPickerProps =
  | {
      books: readonly Book[];
      /** Null while no Book is chosen: the placeholder shows. */
      value: BookId | null;
      onChange: (id: BookId) => void;
      allowFollow?: false;
      /** Shown also when Home is the only Book to pick. */
      alwaysShown?: boolean;
      /** Defaults to "Book"; a Transfer uses "From Book" and "To Book". */
      label?: string;
      error?: string;
    }
  | {
      books: readonly Book[];
      value: BookId | null;
      onChange: (id: BookId | null) => void;
      allowFollow: true;
      alwaysShown?: false;
      label?: string;
      error?: string;
    };

/** A dropdown of Books; hidden until a Business Book exists (or is the value), unless `alwaysShown`. */
export function BookPicker(props: BookPickerProps) {
  const { books, value, label = 'Book', error } = props;
  if (!props.alwaysShown && !isBookPickerShown(books, value)) return null;
  const offered = pickableBooks(books, value);

  return (
    <SelectField
      label={label}
      placeholder={BOOK_PLACEHOLDER}
      value={value ?? (props.allowFollow ? FOLLOW_VALUE : '')}
      error={error}
      onValueChange={(id) => {
        if (props.allowFollow && id === FOLLOW_VALUE) {
          props.onChange(null);
          return;
        }
        const chosen = offered.find((book) => book.id === id);
        if (chosen) props.onChange(chosen.id);
      }}
    >
      {props.allowFollow ? <SelectItem value={FOLLOW_VALUE}>Follow current book</SelectItem> : null}
      {offered.map((book) => (
        <SelectItem key={book.id} value={book.id}>
          {book.isArchived ? `${book.name} · Archived` : book.name}
        </SelectItem>
      ))}
    </SelectField>
  );
}
