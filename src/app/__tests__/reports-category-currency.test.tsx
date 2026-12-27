import type { Statement } from '@/db';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { CATEGORY_SEED, TWO_CURRENCIES } from './helpers/category-seed';
import { renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  window.sessionStorage.clear();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

async function open(seed: readonly Statement[]) {
  renderApp({ path: '/reports/category', from: '/overview', historyKey: 'k1', seed });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await screen.findByRole('heading', { name: 'Category Report' });
  await screen.findByText(/^(Spent|Earned) in December/);
  return user;
}

describe('Category currency picker', () => {
  it('is absent with one currency', async () => {
    await open(CATEGORY_SEED);
    expect(screen.queryByRole('radiogroup', { name: 'Currency' })).toBeNull();
  });

  it('shows the currency with the most rows first and never mixes two', async () => {
    const user = await open(TWO_CURRENCIES);
    const picker = screen.getByRole('radiogroup', { name: 'Currency' });
    const options = within(picker).getAllByRole('radio');
    expect(options.map((option) => option.textContent)).toEqual(['CAD', 'USD']);
    expect(options[0]).toBeChecked();
    expect(screen.queryByText(/12\.34/)).toBeNull();
    await user.click(within(picker).getByRole('radio', { name: 'USD' }));
    expect((await screen.findAllByText(/\$12\.34 USD/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/\$354\.00/)).toBeNull();
  });

  it('falls back to the first currency when the picked one has no rows for the kind', async () => {
    const user = await open(TWO_CURRENCIES);
    await user.click(screen.getByRole('radio', { name: 'USD' }));
    await screen.findAllByText(/\$12\.34 USD/);
    await user.click(screen.getByRole('radio', { name: 'Income' }));
    expect(await screen.findByText('Earned in December')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Currency' })).toBeNull();
    expect(screen.getAllByText(/CAD/).length).toBeGreaterThan(0);
  });
});
