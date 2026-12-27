import { type Book, type BookId, HOME_BOOK_ID } from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { BookPicker } from '../BookPicker';

function book(id: string, over: Partial<Book> = {}): Book {
  return {
    id: id as BookId,
    name: id,
    kind: 'business',
    colour: null,
    icon: null,
    sortOrder: 1,
    isDefault: false,
    isArchived: false,
    ...over,
  };
}
const home = book(HOME_BOOK_ID, { name: 'Home', kind: 'personal', sortOrder: 0, isDefault: true });

describe('BookPicker', () => {
  it('is hidden with only Home', () => {
    const { container } = render(
      <BookPicker books={[home]} value={HOME_BOOK_ID} onChange={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('is shown with an active Business Book', () => {
    const shop = book('shop', { name: 'Shop' });
    render(<BookPicker books={[home, shop]} value={shop.id} onChange={vi.fn()} />);
    expect(screen.getByText('Book')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveTextContent('Shop');
  });

  it('is shown for an archived Book that is the value, marked Archived', () => {
    const old = book('old', { name: 'Old shop', isArchived: true });
    render(<BookPicker books={[home, old]} value={old.id} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveTextContent('Old shop · Archived');
  });

  it('shows the error text', () => {
    const shop = book('shop', { name: 'Shop' });
    render(<BookPicker books={[home, shop]} value={shop.id} onChange={vi.fn()} error="Pick one" />);
    expect(screen.getByText('Pick one')).toBeInTheDocument();
  });

  it('with alwaysShown, asks for a Book and stays when Home is the only one to pick', async () => {
    const old = book('old', { name: 'Old shop', isArchived: true });
    function Controlled() {
      const [value, setValue] = useState<BookId | null>(null);
      return <BookPicker alwaysShown books={[home, old]} value={value} onChange={setValue} />;
    }
    render(<Controlled />);
    const trigger = screen.getByRole('combobox', { name: 'Book' });
    expect(trigger).toHaveTextContent('Choose a book');
    await userEvent.click(trigger);
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await userEvent.click(screen.getByRole('option', { name: 'Home' }));
    expect(screen.getByRole('combobox', { name: 'Book' })).toHaveTextContent('Home');
  });

  it('stays hidden with allowFollow when no active Business Book exists', () => {
    const old = book('old', { name: 'Old shop', isArchived: true });
    const { container } = render(
      <BookPicker allowFollow books={[home, old]} value={null} onChange={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('offers "Follow current book" (null) alongside Home and active Business Books', async () => {
    const shop = book('shop', { name: 'Shop' });
    const onChange = vi.fn();
    function Controlled() {
      const [val, setVal] = useState<BookId | null>(null);
      return (
        <BookPicker
          allowFollow
          books={[home, shop]}
          value={val}
          onChange={(next) => {
            setVal(next);
            onChange(next);
          }}
          label="Default book"
        />
      );
    }
    render(<Controlled />);
    expect(screen.getByText('Default book')).toBeInTheDocument();
    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveTextContent('Follow current book');

    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('option', { name: 'Shop' }));
    expect(onChange).toHaveBeenCalledWith(shop.id);

    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('option', { name: 'Follow current book' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
