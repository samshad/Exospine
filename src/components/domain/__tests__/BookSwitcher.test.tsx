import { ALL_BOOKS_SCOPE, type Book, type BookId, HOME_BOOK_ID } from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { BookSwitcher } from '../BookSwitcher';

function book(id: string, name: string, sortOrder: number): Book {
  return {
    id: id as BookId,
    name,
    kind: id === HOME_BOOK_ID ? 'personal' : 'business',
    colour: null,
    icon: null,
    sortOrder,
    isDefault: id === HOME_BOOK_ID,
    isArchived: false,
  };
}
const LONG_NAME = 'L'.repeat(100);
const books = [book(HOME_BOOK_ID, 'Home', 0), book('long', LONG_NAME, 1)];

describe('BookSwitcher', () => {
  it('lets a part go to a next row and a long Book name wrap', () => {
    render(<BookSwitcher books={books} scope={ALL_BOOKS_SCOPE} onChange={vi.fn()} />);
    expect(screen.getByRole('radiogroup', { name: 'Book' })).toHaveClass('flex-wrap', 'max-w-full');
    for (const part of screen.getAllByRole('radio')) {
      expect(part).toHaveClass('flex-auto', 'wrap-anywhere');
      expect(part).not.toHaveClass('rounded-full');
    }
  });

  it('keeps room for the bold label in every part, and names each part once', () => {
    render(<BookSwitcher books={books} scope={ALL_BOOKS_SCOPE} onChange={vi.fn()} />);
    const parts = screen.getAllByRole('radio');
    expect(parts.map((part) => part.dataset.label)).toEqual(['All Books', 'Home', LONG_NAME]);
    for (const part of parts) {
      expect(part).toHaveClass(
        'after:invisible',
        'after:font-bold',
        'after:content-[attr(data-label)]',
        'after:[grid-area:1/1]',
        '*:[grid-area:1/1]',
      );
      expect(part).toHaveAccessibleName(part.dataset.label);
      expect(part).toHaveTextContent(new RegExp(`^${part.dataset.label ?? ''}$`));
    }
  });

  it('gives the part with the Book menu the same look and one name', () => {
    const two = [...books, book('shop', 'Shop', 2)];
    render(<BookSwitcher books={two} scope={ALL_BOOKS_SCOPE} onChange={vi.fn()} />);
    const part = screen.getByRole('radio', { name: 'Business' });
    expect(part).toHaveAttribute('aria-haspopup', 'menu');
    expect(part).toHaveAttribute('data-label', 'Business');
    expect(part).toHaveClass('flex-auto', 'wrap-anywhere', 'after:content-[attr(data-label)]');
  });

  it('moves with the arrow keys, Home and End in the order of the parts', async () => {
    const onChange = vi.fn();
    render(<BookSwitcher books={books} scope={ALL_BOOKS_SCOPE} onChange={onChange} />);
    screen.getByRole('radio', { name: 'All Books' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Home' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('radio', { name: LONG_NAME })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('radio', { name: 'All Books' })).toHaveFocus();
    expect(onChange).toHaveBeenCalledTimes(3);
  });
});
