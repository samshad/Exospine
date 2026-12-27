import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { CATEGORY_SEED } from './helpers/category-seed';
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

async function open() {
  const rendered = renderApp({
    path: '/reports/category',
    from: '/overview',
    historyKey: 'k1',
    seed: CATEGORY_SEED,
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await screen.findByText('Spent in December');
  return { ...rendered, user };
}

const parts = () => within(screen.getByRole('group', { name: 'Where the money goes' }));

describe('Category share card', () => {
  it('draws the Strip first and groups the 2.00 Category into grey Other', async () => {
    await open();
    expect(screen.getByRole('radio', { name: 'Strip' })).toBeChecked();
    const names = parts()
      .getAllByRole('button')
      .map((part) => part.getAttribute('aria-label'));
    expect(names[0]).toMatch(/^Groceries, \$354\.00 CAD, \d+%$/);
    expect(names).toHaveLength(4);
    expect(names.at(-1)).toMatch(/^Other, \$2\.00 CAD, \d+%$/);
    expect(names.some((name) => name?.startsWith('Other Expense'))).toBe(false);
  });

  it('switches between Strip, Boxes, Pie and Bars, keeping the same parts', async () => {
    const { user } = await open();
    for (const view of ['Boxes', 'Pie', 'Bars']) {
      await user.click(screen.getByRole('radio', { name: view }));
      expect(screen.getByRole('radio', { name: view })).toBeChecked();
      expect(parts().getAllByRole('button')).toHaveLength(4);
    }
    await user.click(screen.getByRole('radio', { name: 'Pie' }));
    expect(screen.getByText('Spent')).toBeInTheDocument();
  });

  it('shows the biggest part in the readout, then the tapped one; Other selects nothing', async () => {
    const { user } = await open();
    const readout = () => screen.getByText(/\$\d.* CAD \d+%/, { selector: 'p[aria-hidden]' });
    expect(readout()).toHaveTextContent('Groceries · $354.00 CAD 83%');
    await user.click(parts().getByRole('button', { name: /^Transport/ }));
    expect(readout()).toHaveTextContent('Transport · $40.00 CAD');
    expect(parts().getByRole('button', { name: /^Transport/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(parts().getByRole('button', { name: /^Other/ }));
    expect(readout()).toHaveTextContent(/^Other · /);
    expect(parts().getByRole('button', { name: /^Other/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(parts().getAllByRole('button', { pressed: true })).toEqual([
      parts().getByRole('button', { name: /^Transport/ }),
    ]);
  });

  it('lists every Category in Benchmarks, with its average and change words', async () => {
    await open();
    const card = within(
      screen.getByRole('region', { name: 'Category Benchmarks · Current vs Rolling Average' }),
    );
    const rows = card.getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('button')?.textContent)).toEqual([
      'Groceries',
      'Transport',
      'Dining Out',
      'Other Expense',
    ]);
    expect(rows[0]).toHaveTextContent('18% above');
    expect(rows[0]).toHaveTextContent('avg $300.00 CAD/mo');
    expect(rows[1]).toHaveTextContent('new');
    expect(rows[2]).toHaveTextContent('50% below');
    expect(card.getByText('This period')).toBeInTheDocument();
    expect(card.getByText('Average (1 yr)')).toBeInTheDocument();
  });

  it('folds the zero row (an electricity bill not yet paid) and never lists unused Categories', async () => {
    const { user } = await open();
    expect(screen.queryByText('Utilities')).toBeNull();
    expect(screen.queryByText('Entertainment')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show 1 more with zero in December' }));
    expect(screen.getByText('Utilities')).toBeInTheDocument();
    expect(screen.queryByText('Entertainment')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Hide 1 with zero in December' }));
    expect(screen.queryByText('Utilities')).toBeNull();
  });
});
