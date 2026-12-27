import type { Statement } from '@/db';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const BUSINESS: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz', 'Acme', 'business', 0, 0)`,
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

describe('Overview header', () => {
  it('shows the date with the zone name, the title and no scope line without a Business Book', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    expect(
      await screen.findByText('SUNDAY, DECEMBER 13, 2026 · Atlantic Time'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();
    expect(screen.queryByText(/^Scope:/)).toBeNull();
  });

  it('shows the scope line while the Book switch is shown', async () => {
    renderApp({ path: '/overview', seed: [...ONBOARDED, BUSINESS] });
    expect(await screen.findByText('Scope: All Books')).toBeInTheDocument();
  });

  it('opens the new-Entry editor with Overview behind it', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const link = await screen.findByRole('link', { name: '+ New Entry' });
    expect(link).toHaveAttribute('href', '/entries/new');
    await user.click(link);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Your Money Overview', hidden: true }),
    ).toBeInTheDocument();
  });
});
