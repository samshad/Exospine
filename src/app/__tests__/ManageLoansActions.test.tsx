import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { dialog } from './helpers/loan-editor-setup';
import {
  CAR,
  DONE,
  OLD,
  openArchived,
  openManage,
  rowOf,
  ROWS,
} from './helpers/manage-loans-setup';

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

const gone = (name: string) =>
  waitFor(() => {
    expect(screen.queryByRole('link', { name })).toBeNull();
  });

describe('Manage loans actions (stories 59, 91 to 93)', () => {
  it('archives through the F7 dialog, moves the Loan to Archived and offers no Undo', async () => {
    const { user } = openManage();
    await screen.findByRole('link', { name: 'Car loan' });
    await user.click(within(rowOf('Car loan')).getByRole('button', { name: 'Archive loan' }));
    const ask = await dialog('Archive loan?');
    await user.click(within(ask).getByRole('button', { name: 'Archive loan' }));
    expect(await screen.findByText('Archived "Car loan"')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    await gone('Car loan');
    await openArchived(user);
    expect(screen.getByRole('link', { name: 'Car loan' })).toBeVisible();
  });

  it('unarchives a Loan with no remembered plan at once', async () => {
    const { user } = openManage();
    await openArchived(user);
    await user.click(within(rowOf('Old loan')).getByRole('button', { name: 'Unarchive' }));
    expect(await screen.findByText('Unarchived "Old loan"')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archived loans' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Old loan' })).toBeVisible();
  });

  it('asks "Turn the plan back on?" when the archived Loan remembers a plan', async () => {
    const { user } = openManage(
      [CAR, OLD],
      [
        ...ROWS,
        { sql: 'UPDATE loans SET archived_installment_count = 4 WHERE id = ?', params: [OLD.id] },
      ],
    );
    await openArchived(user);
    await user.click(within(rowOf('Old loan')).getByRole('button', { name: 'Unarchive' }));
    const ask = await dialog('Turn the plan back on?');
    expect(within(ask).getByRole('button', { name: 'Restore without plan' })).toBeEnabled();
    expect(screen.queryByText('Unarchived "Old loan"')).toBeNull();
    await user.click(within(ask).getByRole('button', { name: 'Restore without plan' }));
    expect(await screen.findByText('Unarchived "Old loan"')).toBeVisible();
  });

  it('deletes an unused Loan at once with an Undo toast', async () => {
    const { user } = openManage();
    await screen.findByRole('link', { name: 'Car loan' });
    const del = within(rowOf('Car loan')).getByRole('button', { name: 'Delete loan' });
    await waitFor(() => {
      expect(del).toBeEnabled();
    });
    await user.click(del);
    expect(await screen.findByText('Deleted "Car loan"')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible();
    await gone('Car loan');
  });

  it('refuses a used Loan and offers Archive instead', async () => {
    const { user } = openManage();
    await screen.findByRole('link', { name: 'Paid back' });
    const del = within(rowOf('Paid back')).getByRole('button', { name: 'Delete loan' });
    await waitFor(() => {
      expect(del).toBeEnabled();
    });
    await user.click(del);
    const refused = await dialog(`Can't delete "${DONE.name}"`);
    expect(screen.queryByText('Deleted "Paid back"')).toBeNull();
    await user.click(within(refused).getByRole('button', { name: 'Archive instead' }));
    expect(await dialog('Archive loan?')).toBeVisible();
  });

  it('shows the Settled badge on a settled archived Loan only', async () => {
    const { user } = openManage([CAR, OLD, { ...DONE, isArchived: true }]);
    await openArchived(user);
    expect(within(rowOf('Paid back')).getByText('Settled')).toBeVisible();
    expect(within(rowOf('Old loan')).queryByText('Settled')).toBeNull();
  });

  it('deletes an archived Loan from the Archived section', async () => {
    const { user } = openManage();
    await openArchived(user);
    await user.click(within(rowOf('Old loan')).getByRole('button', { name: 'Delete loan' }));
    expect(await screen.findByText('Deleted "Old loan"')).toBeVisible();
    await gone('Old loan');
  });
});
