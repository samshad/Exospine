import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { DeletedRow } from '../../model/deleted-groups';
import { DeletedItemRow } from '../DeletedItemRow';

function makeRow(overrides: Partial<DeletedRow>): DeletedRow {
  return {
    id: 'r1',
    itemType: 'saved-report',
    badge: 'Saved Report',
    title: 'Quarterly tax report',
    amount: null,
    dateText: null,
    accountText: '',
    halves: [],
    contents: [],
    ...overrides,
  };
}

function renderRow(row: DeletedRow) {
  render(
    <ul>
      <DeletedItemRow
        row={row}
        busy={false}
        onRestore={vi.fn()}
        onDeleteForever={vi.fn()}
        onOpenContents={vi.fn()}
      />
    </ul>,
  );
  return screen.getByText(row.badge).parentElement;
}

describe('DeletedItemRow narrow-screen layout', () => {
  it('gives the text block a flex-basis so the actions can wrap below it', () => {
    const block = renderRow(makeRow({}));
    expect(block).toHaveClass('basis-48', 'min-w-0');
  });

  it('keeps the same text block for an item with contents', () => {
    const block = renderRow(
      makeRow({ itemType: 'category', badge: 'Category', contents: ['Groceries'] }),
    );
    expect(block).toHaveClass('basis-48', 'min-w-0');
  });
});
