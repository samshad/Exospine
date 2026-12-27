import { bookSeed, testBook } from '@/db/testing';
import { HOME_BOOK_ID, type BookScope } from '@/domain';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { INCOME } from './helpers/loan-editor-setup';
import { CAR, OLD, openManage, rowOf, SAM, ROWS } from './helpers/manage-loans-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

const names = () =>
  screen
    .getAllByRole('button', { name: /^Reorder / })
    .map((handle) => handle.getAttribute('aria-label')?.replace('Reorder ', '') ?? '');
const moveDown = (name: string) =>
  within(
    screen.getByRole('button', { name: `Reorder ${name}` }).closest('li') ?? document.body,
  ).getByRole('button', { name: 'Move down' });

describe('Manage loans (story 59)', () => {
  it('shows the header, search, the Active and Archived sections and the switch', async () => {
    openManage();
    expect(await screen.findByRole('heading', { name: 'Manage goals & loans' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'New loan' })).toHaveAttribute(
      'href',
      '/plan/loans/new',
    );
    expect(screen.getByRole('textbox', { name: 'Search loans...' })).toBeVisible();
    expect(screen.getByText('Active loans')).toBeVisible();
    expect(screen.getByText('Drag to reorder')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Archived loans' })).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Loans' })).toBeChecked();
    expect(names()).toEqual(['Car loan', 'Loan to Sam', 'Paid back']);
  });

  it('shows "To pay", "To collect" and "All settled" with the Settled badge, and opens the editor', async () => {
    openManage();
    await screen.findByRole('link', { name: 'Car loan' });
    expect(rowOf('Car loan')).toHaveTextContent('To pay $5,000.00 CAD');
    expect(rowOf('Loan to Sam')).toHaveTextContent('To collect $1,000.00 CAD');
    const done = rowOf('Paid back');
    expect(within(done).getByText('All settled')).toBeVisible();
    expect(within(done).getByText('Settled')).toBeVisible();
    expect(done).not.toHaveTextContent('$');
    expect(screen.getByRole('link', { name: 'Car loan' })).toHaveAttribute(
      'href',
      '/plan/loans/l-car/edit',
    );
  });

  it('shows the Book name on each row once a Business Book is active', async () => {
    const business = testBook();
    openManage([CAR, { ...SAM, bookId: business.id }], [...bookSeed([business]), ...ROWS]);
    await screen.findByRole('link', { name: 'Car loan' });
    await waitFor(() => {
      expect(within(rowOf('Loan to Sam')).getByText(business.name)).toBeVisible();
    });
    expect(within(rowOf('Car loan')).queryByText(business.name)).toBeNull();
  });

  it('has the Archive and Delete tooltips, and Unarchive and Delete on an archived row', async () => {
    const { user } = openManage();
    await screen.findByRole('link', { name: 'Car loan' });
    expect(within(rowOf('Car loan')).getByRole('button', { name: 'Archive loan' })).toBeVisible();
    expect(within(rowOf('Car loan')).getByRole('button', { name: 'Delete loan' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Archived loans' }));
    const old = rowOf('Old loan');
    expect(within(old).getByRole('button', { name: 'Unarchive' })).toBeVisible();
    expect(within(old).getByRole('button', { name: 'Delete loan' })).toBeVisible();
    expect(within(old).queryByRole('button', { name: 'Archive loan' })).toBeNull();
  });

  it('shows the empty state with New loan when there are no Loans', async () => {
    openManage([], []);
    expect(await screen.findByText('No loans yet')).toBeVisible();
    expect(screen.getAllByRole('link', { name: 'New loan' })).toHaveLength(2);
    expect(screen.getByRole('radio', { name: 'Loans' })).toBeVisible();
  });

  it('shows "Could not load your loans." with Retry when the read fails', async () => {
    openManage([CAR], [{ sql: 'DROP TABLE loans', params: [] }]);
    expect(await screen.findByText('Could not load your loans.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
  });

  it.each<[string, BookScope, string, string]>([
    ['Home', { kind: 'one', bookId: HOME_BOOK_ID }, 'Car loan', 'Loan to Sam'],
    ['the Business Book', { kind: 'all-except', bookId: HOME_BOOK_ID }, 'Loan to Sam', 'Car loan'],
  ])(
    'follows the Book switch: with %s chosen only its Loans are listed',
    async (_, scope, shown, hidden) => {
      const business = testBook();
      useBookScopeStore.setState({ scope });
      const { user } = openManage(
        [CAR, { ...SAM, bookId: business.id }, { ...OLD, bookId: business.id }],
        [...bookSeed([business]), ...ROWS],
      );
      await screen.findByRole('link', { name: shown });
      expect(screen.queryByRole('link', { name: hidden })).toBeNull();
      const archived = screen.queryByRole('button', { name: 'Archived loans' });
      if (scope.kind === 'one') expect(archived).toBeNull();
      else {
        await user.click(archived ?? screen.getByRole('button', { name: 'Archived loans' }));
        expect(screen.getByRole('link', { name: 'Old loan' })).toBeVisible();
      }
    },
  );
});

describe('Manage loans order (story 59)', () => {
  const saved = () =>
    waitFor(() => {
      expect(screen.queryByText(/not saved/)).toBeNull();
    });

  it('saves a move at once and keeps it after leaving the page', async () => {
    const { user, router } = openManage();
    await screen.findByRole('button', { name: 'Reorder Car loan' });
    await user.click(moveDown('Car loan'));
    expect(names()).toEqual(['Loan to Sam', 'Car loan', 'Paid back']);
    await saved();
    await act(() => router.navigate('/plan'));
    await act(() => router.navigate('/plan/loans/manage'));
    await screen.findByRole('button', { name: 'Reorder Car loan' });
    expect(names()).toEqual(['Loan to Sam', 'Car loan', 'Paid back']);
  });

  it('keeps a Loan moved above one shown on Overview, after leaving the page', async () => {
    const { user, router } = openManage([{ ...CAR, isPinned: true }, SAM]);
    await screen.findByRole('button', { name: 'Reorder Car loan' });
    await user.click(moveDown('Car loan'));
    await saved();
    await act(() => router.navigate('/plan'));
    await screen.findByRole('link', { name: /Car loan/ });
    await act(() => router.navigate('/plan/loans/manage'));
    await screen.findByRole('button', { name: 'Reorder Car loan' });
    expect(names()).toEqual(['Loan to Sam', 'Car loan']);
  });

  it('keeps the place of a Loan when Show on Overview is switched on', async () => {
    const { user, router } = openManage([CAR, { ...SAM, countedCategoryId: INCOME.id }]);
    await screen.findByRole('button', { name: 'Reorder Car loan' });
    await act(() => router.navigate('/plan/loans/l-sam/edit'));
    await user.click(await screen.findByRole('button', { name: /More options/ }));
    await user.click(screen.getByRole('switch', { name: 'Show on Overview' }));
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await act(() => router.navigate('/plan/loans/manage'));
    await screen.findByRole('button', { name: 'Reorder Car loan' });
    expect(names()).toEqual(['Car loan', 'Loan to Sam']);
  });

  it('drops a row onto another with drag and drop', async () => {
    openManage();
    const handle = await screen.findByRole('button', { name: 'Reorder Paid back' });
    const target = screen.getByRole('button', { name: 'Reorder Car loan' }).closest('li');
    if (target === null) throw new Error('no row');
    const data = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(handle, { dataTransfer: data });
    fireEvent.dragOver(target, { dataTransfer: data });
    fireEvent.drop(target, { dataTransfer: data });
    expect(names()).toEqual(['Paid back', 'Car loan', 'Loan to Sam']);
    await saved();
  });
});

describe('Manage loans search (story 60)', () => {
  it('filters by name, says when nothing matches and clears the search', async () => {
    const { user } = openManage();
    await screen.findByRole('link', { name: 'Car loan' });
    const box = screen.getByRole('textbox', { name: 'Search loans...' });
    await user.type(box, 'sam');
    expect(screen.queryByRole('link', { name: 'Car loan' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Loan to Sam' })).toBeVisible();
    await user.clear(box);
    await user.type(box, 'zzz');
    expect(await screen.findByText('No loans match "zzz"')).toBeVisible();
    expect(screen.getByText('Try a different search term or clear the filter.')).toBeVisible();
    expect(screen.queryByText('Active loans')).toBeNull();
    await user.click(screen.getByText('Clear search'));
    expect(box).toHaveValue('');
    expect(await screen.findByRole('link', { name: 'Car loan' })).toBeVisible();
  });

  it('device Back clears the search first, then leaves the page', async () => {
    const { user, router } = openManage(undefined, undefined, '/plan/loans/manage', '/plan');
    await screen.findByRole('link', { name: 'Car loan' });
    const box = screen.getByRole('textbox', { name: 'Search loans...' });
    await user.type(box, 'ca');
    await act(() => router.navigate(-1));
    await waitFor(() => {
      expect(box).toHaveValue('');
    });
    expect(router.state.location.pathname).toBe('/plan/loans/manage');
    await act(() => router.navigate(-1));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan');
    });
  });
});
