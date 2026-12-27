import { type Book, type BookId, type Entry, minorUnits } from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EUR, standardEntry } from '../../../domain/__tests__/standard-entry-fixtures';
import { EntryRow } from '../EntryRow';

function eur45(): Partial<Entry> {
  const amount = minorUnits(4500);
  if (!amount.ok) throw new Error('bad amount');
  return { equivalentAmount: amount.value, equivalentCurrency: EUR };
}

const studio: Book = {
  id: 'studio' as BookId,
  name: 'Studio',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: false,
};

/** The box beside the icon: it holds every part of the row, in reading order. */
function content(): Element {
  const box = screen.getByRole('button').lastElementChild;
  if (box === null) throw new Error('no content box');
  return box;
}

function row(props: Partial<Parameters<typeof EntryRow>[0]> = {}, over: Partial<Entry> = {}) {
  return render(
    <EntryRow
      entry={standardEntry(over)}
      accountName="Cash"
      categoryName="Food"
      books={[]}
      onOpen={vi.fn()}
      {...props}
    />,
  );
}

describe('EntryRow', () => {
  it('renders as before without the new props: no checkbox, no Transfer icon', () => {
    row();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('img', { name: 'Transfer' })).toBeNull();
    expect(screen.getByText('Lunch')).toBeInTheDocument();
    expect(screen.getByText('Cash · Food')).toBeInTheDocument();
  });

  it('draws `detail` inside its button, so it is heard with the Entry', () => {
    row({ detail: <span>Tax paid $13.00</span> });
    const open = screen.getByRole('button');
    expect(open).toHaveAccessibleName(/Lunch.*Tax paid \$13\.00/);
    const cell = screen.getByText('Tax paid $13.00').parentElement;
    expect(open.contains(cell)).toBe(true);
    // Last, on a line of its own at every width, and it starts under the title.
    expect(cell).toBe(content().lastElementChild);
    expect(cell).toHaveClass('order-4', 'basis-full', 'min-w-0');
    expect(cell).toHaveClass('sm:col-start-1', 'sm:col-end-5', 'sm:row-start-3');
  });

  it('adds no row without `detail`', () => {
    row();
    expect(screen.getByRole('button').querySelector('.row-start-4')).toBeNull();
    expect(content().querySelector('.order-4')).toBeNull();
  });

  it('is heard as title, second line, Book, amount, Equivalent, whatever the order on screen', () => {
    row({ books: [studio], tagLabel: 'Loan payment' }, { ...eur45(), bookId: studio.id });
    expect(screen.getByRole('button').textContent).toBe(
      'LunchLoan paymentCash · FoodStudio−\u2060$12.50 USD€45.00 EUR',
    );
    expect(screen.getByRole('button')).toHaveAccessibleName(
      'LunchLoan paymentCash · FoodStudio−\u2060$12.50 USD€45.00 EUR',
    );
  });

  it('is heard as "Transfer, From → To", title, Book, amount for a Transfer', () => {
    row(
      { pair: { fromName: 'Cash', toName: 'Savings' }, books: [studio] },
      { title: 'Rent top-up', bookId: studio.id },
    );
    expect(screen.getByRole('button').textContent).toBe(
      'Cash → SavingsRent top-upStudio$12.50 USD',
    );
    expect(screen.getByRole('button')).toHaveAccessibleName(
      'TransferCash→ SavingsRent top-upStudio$12.50 USD',
    );
  });

  it('keeps the checkbox and the open button as siblings, each working alone', async () => {
    const onOpen = vi.fn();
    const onToggle = vi.fn();
    row({ selectable: true, onOpen, onToggle });
    const box = screen.getByRole('checkbox', { name: 'Select Lunch' });
    const open = screen.getByRole('button');
    expect(open.contains(box)).toBe(false);
    expect(box.parentElement).toBe(open.parentElement);
    await userEvent.click(box);
    expect(onToggle).toHaveBeenCalledWith(false);
    expect(onOpen).not.toHaveBeenCalled();
    await userEvent.click(open);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('reports Shift-click and shows the selected state', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    row({ selectable: true, selected: true, onToggle });
    const box = screen.getByRole('checkbox', { name: 'Select Lunch' });
    expect(box).toBeChecked();
    await user.keyboard('{Shift>}');
    await user.click(box);
    await user.keyboard('{/Shift}');
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('shows a pair as "From → To", unsigned and uncoloured, with a Transfer icon', () => {
    row({ pair: { fromName: 'Cash', toName: 'Savings' } });
    expect(screen.getByRole('button')).toHaveTextContent(/Cash\s+→ Savings/);
    expect(screen.getByRole('img', { name: 'Transfer' })).toBeInTheDocument();
    const amount = screen.getByText('$12.50 USD');
    expect(amount).toBeInTheDocument();
    expect(amount).toHaveClass('text-foreground');
    expect(screen.queryByText(/[+−-]\u2060?\$/)).toBeNull();
  });

  it('shows both names of a Transfer: "→ To" takes a second line when they do not fit on one (D22)', () => {
    row({ pair: { fromName: 'Cash', toName: 'Savings' } }, { title: 'Rent top-up' });
    const from = screen.getByText('Cash');
    const to = screen.getByText(/→ Savings/);
    // The box wraps between the names, so neither name takes the other's width.
    expect(from.parentElement).toBe(to.parentElement);
    expect(from.parentElement).toHaveClass('flex', 'flex-wrap');
    // A name longer than the whole line is cut there.
    expect(from).toHaveClass('max-w-full', 'truncate');
    expect(to).toHaveClass('max-w-full', 'truncate');
    expect(screen.getByText('Rent top-up')).toHaveClass('text-muted-foreground');
  });

  it('never lets a long Transfer title print over the amount at phone width', () => {
    row({ pair: { fromName: 'Cash', toName: 'Savings' } });
    const to = screen.getByText(/→ Savings/);
    // Each name is capped at the title box, and that box may shrink.
    expect(to).toHaveClass('max-w-full', 'truncate');
    expect(to.parentElement).toHaveClass('min-w-0');
    // The amount is a box of its own beside it; without room for 8rem of title it moves under it.
    const amount = screen.getByText('$12.50 USD').parentElement;
    expect(amount?.contains(to)).toBe(false);
    expect(amount?.parentElement).toBe(content());
    expect(content()).toHaveClass('flex', 'flex-wrap');
    expect(to.parentElement).toHaveClass('flex-[1_1_8rem]');
    expect(amount).toHaveClass('order-1', 'ml-auto', 'shrink-0', 'max-w-full');
    expect(amount).toHaveClass('sm:col-start-4', 'sm:row-start-1');
  });

  it('keeps the amount beside the title and the Book pill below them on a phone', () => {
    row({ books: [studio] }, { bookId: studio.id });
    const pill = screen.getByText('Studio').parentElement;
    const amount = screen.getByText(/12\.50 USD/).parentElement;
    // The title has no order class (0), the amount 1, the line break 2, the rest 3.
    expect(screen.getByText('Lunch').className).not.toMatch(/(^|\s)order-/);
    // Without 8rem left for the title, the amount moves under it.
    expect(screen.getByText('Lunch')).toHaveClass('min-w-0', 'flex-[1_1_8rem]');
    expect(amount).toHaveClass('order-1');
    const lineBreak = content().querySelector('[aria-hidden="true"]');
    expect(lineBreak).toHaveClass('order-2', 'basis-full', 'sm:hidden');
    expect(screen.getByText('Cash · Food')).toHaveClass('order-3');
    // It asks for its whole width, so a pill that does not fit beside it takes a line of its own.
    expect(screen.getByText('Cash · Food')).toHaveClass('min-w-0', 'flex-[1_1_auto]');
    expect(pill).toHaveClass('order-3', 'max-w-full', 'min-w-0', 'empty:hidden');
    // From sm: its own column before the amount, at most about a third of the row.
    expect(pill).toHaveClass('sm:col-start-3', 'sm:row-start-1', 'sm:row-end-3');
    expect(content()).toHaveClass(
      'sm:grid',
      'sm:grid-cols-[minmax(10rem,1fr)_max-content_fit-content(35%)_fit-content(40%)]',
    );
  });

  it('puts the tag under the title below sm, and in the right cluster from sm', () => {
    row({ tagLabel: 'Balance correction' });
    const tag = screen.getByText('Balance correction');
    const second = screen.getByText('Cash · Food');
    // Below sm: after the line break, before the second line, which moves down when it does not fit beside the tag.
    expect(tag).toHaveClass('order-3', 'max-w-full');
    expect(second).toHaveClass('order-3', 'min-w-0', 'flex-[1_1_auto]', 'truncate');
    expect(tag.compareDocumentPosition(second)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // From sm: beside the title and the second line, which stand under each other.
    expect(tag).toHaveClass('sm:col-start-2', 'sm:row-start-1', 'sm:row-end-3');
    expect(second).toHaveClass('sm:col-start-1', 'sm:row-start-2');
  });

  it('keeps the second line under the title when there is no tag', () => {
    row();
    const second = screen.getByText('Cash · Food');
    expect(second).toHaveClass('order-3', 'sm:col-start-1', 'sm:row-start-2');
    // Straight after the title: nothing takes a line between them.
    expect(second.previousElementSibling).toBe(screen.getByText('Lunch'));
  });

  it('shows the Equivalent under the amount with its code once', () => {
    row({}, eur45());
    const line = screen.getByText('€45.00 EUR');
    expect(line).toBeInTheDocument();
    expect(line).toHaveClass('text-muted-foreground');
    expect(screen.getAllByText(/EUR/)).toHaveLength(1);
  });

  it('has no leading separator when the Account name is empty', () => {
    row({ accountName: '' });
    expect(screen.getByText('Food')).toBeInTheDocument();
    expect(screen.queryByText(/^ · /)).toBeNull();
  });

  it('omits Account name when accountName is null or undefined', () => {
    row({ accountName: null });
    expect(screen.getByText('Food')).toBeInTheDocument();
    expect(screen.queryByText(/Cash/)).toBeNull();
  });

  it('shows tagLabel when provided and omits it when null', () => {
    const { rerender } = row({ accountName: null, tagLabel: 'Transfer' });
    expect(screen.getByText('Transfer')).toBeInTheDocument();
    rerender(
      <EntryRow
        entry={standardEntry()}
        accountName={null}
        categoryName="Food"
        books={[]}
        onOpen={vi.fn()}
        tagLabel={null}
      />,
    );
    expect(screen.queryByText('Transfer')).toBeNull();
  });

  it('renders the tag once, ahead of the second line (rule 12 at 360 px)', () => {
    row({ tagLabel: 'Loan payment' });
    const tags = screen.getAllByText('Loan payment');
    expect(tags).toHaveLength(1);
    const [tag] = tags;
    const second = screen.getByText('Cash · Food');
    // One element moves by CSS: below sm it comes after the line break, so the title keeps the width.
    expect(tag?.parentElement).toBe(content());
    expect(tag?.compareDocumentPosition(second)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(tag?.className).toMatch(/(^|\s)order-3\b/);
    expect(screen.getByText('Lunch').className).toMatch(/\btruncate\b/);
  });

  it('stacks the title and the second line in one column from sm, with no span shorthand', () => {
    row({ tagLabel: 'Loan payment', detail: <span>Tax paid $13.00</span> });
    // A col-span/row-span utility is the grid-column/grid-row shorthand: it resets the start line,
    // so a cell can slide into another column on desktop.
    for (const cell of Array.from(content().children)) {
      expect(cell.getAttribute('class')).not.toMatch(/(col|row)-span-/);
    }
    expect(screen.getByText('Lunch')).toHaveClass(
      'sm:col-start-1',
      'sm:row-start-1',
      'sm:self-end',
    );
    expect(screen.getByText('Cash · Food')).toHaveClass(
      'sm:col-start-1',
      'sm:row-start-2',
      'sm:self-start',
    );
    // The icon is beside the box, not in its columns, so title and second line start at one edge.
    expect(content().querySelector('svg')).toBeNull();
  });
});
