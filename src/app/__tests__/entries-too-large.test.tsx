import { entrySeed } from '@/db/testing';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { huge, notices, TOO_LARGE } from './helpers/too-large-data';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function open(path: string) {
  const rendered = renderApp({
    path,
    seed: [...ONBOARDED, ...entrySeed([huge('big-a'), huge('big-b')])],
  });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

describe('Entries too large', () => {
  it('keeps the summary line with Too large to show and shows the notice', async () => {
    open('/entries?cur=CAD');
    const summary = await screen.findByRole('group', { name: 'Summary' });
    await waitFor(() => {
      expect(within(summary).getAllByText(TOO_LARGE).length).toBeGreaterThan(0);
    });
    expect(within(summary).getByText(/Income/)).toBeInTheDocument();
    expect(within(summary).getByText(/Net/)).toBeInTheDocument();
    expect(notices()).toHaveLength(1);
  });

  it('shows Too large to show on the day header, newest first, with the notice', async () => {
    open('/entries');
    const header = await screen.findByRole('heading', { name: /Dec 10/ });
    const day = header.parentElement;
    if (!day) throw new Error('no day header');
    expect(within(day).getByText(TOO_LARGE)).toBeInTheDocument();
    expect(notices()).toHaveLength(1);
  });

  it('the notice link keeps the filter and sorts by Largest amount', async () => {
    const { user, router } = open('/entries?cur=CAD');
    await user.click(await screen.findByRole('link', { name: 'Show largest amounts' }));
    await waitFor(() => {
      expect(new URLSearchParams(router.state.location.search).get('sort')).toBe('largest');
    });
    expect(router.state.location.pathname).toBe('/entries');
    expect(new URLSearchParams(router.state.location.search).getAll('cur')).toEqual(['CAD']);
  });
});
