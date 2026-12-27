import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ReorderList } from '../ReorderList';

const items = [
  { id: 'a', name: 'Cash' },
  { id: 'b', name: 'Card' },
  { id: 'c', name: 'Bank' },
];

const row = (name: string) => screen.getByText(name).closest('li') as HTMLElement;

function setup() {
  const onMoveTo = vi.fn();
  render(
    <ReorderList
      items={items}
      handleLabel={(name) => `Reorder ${name}`}
      onMoveTo={onMoveTo}
      renderRow={(item) => <span>{item.name}</span>}
      renderActions={(item) => <a href={`/${item.id}`}>Edit {item.name}</a>}
    />,
  );
  return onMoveTo;
}

describe('ReorderList', () => {
  it('moves with the Move buttons', async () => {
    const onMoveTo = setup();
    await userEvent.click(within(row('Cash')).getByRole('button', { name: 'Move down' }));
    expect(onMoveTo).toHaveBeenCalledWith('a', 1);
    await userEvent.click(within(row('Bank')).getByRole('button', { name: 'Move up' }));
    expect(onMoveTo).toHaveBeenCalledWith('c', 1);
  });

  it('disables Move up on the first row and Move down on the last', () => {
    setup();
    expect(within(row('Cash')).getByRole('button', { name: 'Move up' })).toBeDisabled();
    expect(within(row('Bank')).getByRole('button', { name: 'Move down' })).toBeDisabled();
  });

  it('moves with the arrow keys on the handle', async () => {
    const onMoveTo = setup();
    screen.getByRole('button', { name: 'Reorder Card' }).focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(onMoveTo).toHaveBeenCalledWith('b', 0);
    await userEvent.keyboard('{ArrowDown}');
    expect(onMoveTo).toHaveBeenCalledWith('b', 2);
  });

  it('moves by dragging a handle onto another row', () => {
    const onMoveTo = setup();
    const data = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(screen.getByRole('button', { name: 'Reorder Cash' }), {
      dataTransfer: data,
    });
    const target = screen.getByText('Bank').closest('li') as HTMLElement;
    fireEvent.dragOver(target);
    fireEvent.drop(target);
    expect(onMoveTo).toHaveBeenCalledWith('a', 2);
  });

  it('renders the actions', () => {
    setup();
    expect(screen.getByRole('link', { name: 'Edit Cash' })).toBeInTheDocument();
  });
});
