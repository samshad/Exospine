import { type Book, type BookId } from '@/domain';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BookPill } from '../BookPill';

const studio: Book = {
  id: 'studio' as BookId,
  name: 'W'.repeat(100),
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: false,
};

describe('BookPill', () => {
  it('wraps a long name with no space inside its pill, keeping the whole name', () => {
    render(<BookPill bookId={studio.id} books={[studio]} />);

    const pill = screen.getByText(studio.name);
    expect(pill).toHaveClass(
      'max-w-full',
      'min-w-0',
      'shrink',
      'whitespace-normal',
      'wrap-anywhere',
    );
    expect(pill).not.toHaveClass('shrink-0');
    expect(pill).not.toHaveClass('whitespace-nowrap');
  });
});
