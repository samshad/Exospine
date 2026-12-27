import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-14T03:58:00Z')); // Dec 13, 23:58 in Halifax
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Calendar rolls over at midnight (story 88)', () => {
  it('moves the today mark and the selected day to the new day', async () => {
    renderApp({ path: '/entries/calendar', seed: ONBOARDED });
    const before = await screen.findByRole('button', { name: /Sunday, December 13, 2026/ });
    expect(before).toHaveAttribute('aria-current', 'date');
    expect(before).toHaveAttribute('aria-pressed', 'true');

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    const after = await screen.findByRole('button', { name: /Monday, December 14, 2026/ });
    await vi.waitFor(() => {
      expect(after).toHaveAttribute('aria-current', 'date');
    });
    expect(after).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /December 13, 2026/ })).not.toHaveAttribute(
      'aria-current',
    );
    expect(screen.getByRole('link', { name: 'New Entry' })).toHaveAttribute(
      'href',
      '/entries/new?date=2026-12-14',
    );
  });
});
