import { testBook } from '@/db/testing';
import { type BookId, HOME_BOOK_ID } from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { BulkBookDialog } from '../components/BulkBookDialog';

it('can move entries out of the only Business Book when that is archived', async () => {
  const user = userEvent.setup();
  const onMove = vi.fn();
  const home = testBook({ id: HOME_BOOK_ID, name: 'Home', kind: 'personal', isDefault: true });
  const shop = testBook({ id: 'shop' as BookId, name: 'Shop', isArchived: true });
  render(
    <BulkBookDialog
      data={{
        eligible: 2,
        selected: 2,
        books: [home, shop],
        initialBookId: null,
        saving: false,
        onMove,
        onCancel: vi.fn(),
      }}
    />,
  );
  const move = screen.getByRole('button', { name: 'Move' });
  expect(move).toBeDisabled();
  await user.click(screen.getByRole('combobox', { name: 'Book' }));
  await user.click(screen.getByRole('option', { name: 'Home' }));
  expect(screen.getByRole('combobox', { name: 'Book' })).toHaveTextContent('Home');
  await user.click(move);
  expect(onMove).toHaveBeenCalledExactlyOnceWith(HOME_BOOK_ID);
});
