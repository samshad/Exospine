import {
  EMPTY_FILTER,
  parseAccountId,
  parseBudgetId,
  parseCategoryId,
  parseCivilDate,
  parseCurrencyCode,
  type AccountId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type EntryFilter,
  type GoalId,
  type LoanId,
} from '@/domain';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { EntryFilterBar } from '../entry-filter/EntryFilterBar';
import { filterChips } from '../entry-filter/filter-chips';

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error('bad fixture');
  return r.value;
}
const date = (t: string): CivilDate => must(parseCivilDate(t));
const acc: AccountId = must(parseAccountId('a1'));
const food: CategoryId = must(parseCategoryId('food'));
const trip = must(parseBudgetId('trip'));
const goal = 'goal-car' as GoalId;
const loan = 'loan-sam' as LoanId;
const cad: CurrencyCode = must(parseCurrencyCode('CAD'));
const names = {
  accounts: new Map([[acc, 'Chequing']]),
  categories: new Map([[food, 'Food']]),
  budgets: new Map([[trip, 'Trip']]),
  goals: new Map([[goal, 'Car']]),
  loans: new Map([[loan, 'Sam']]),
};

function Harness({
  initial,
  onChange,
}: {
  initial: EntryFilter;
  onChange?: (f: EntryFilter) => void;
}) {
  const [filter, setFilter] = useState(initial);
  return (
    <EntryFilterBar
      filter={filter}
      moreFiltersCount={0}
      names={names}
      onChange={(f) => {
        setFilter(f);
        onChange?.(f);
      }}
      onOpenFilters={vi.fn()}
    />
  );
}

describe('EntryFilterBar', () => {
  it('shows the toolbar texts and no Reset, Download CSV or Taxed only', () => {
    render(<Harness initial={EMPTY_FILTER} />);
    expect(
      screen.getByPlaceholderText('Search by name, note, account, or category…'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Date range' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More filters' })).toBeInTheDocument();
    for (const name of ['All', 'Income', 'Expense']) {
      expect(screen.getByRole('radio', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Sort: Newest first' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
    expect(screen.queryByText(/Download CSV|Taxed only/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  it('shows the count only when it is above zero', () => {
    render(
      <EntryFilterBar
        filter={EMPTY_FILTER}
        moreFiltersCount={2}
        names={names}
        onChange={vi.fn()}
        onOpenFilters={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'More filters (2)' })).toBeInTheDocument();
  });

  it('types a search, clears it, and offers Reset', async () => {
    render(<Harness initial={EMPTY_FILTER} />);
    await userEvent.type(screen.getByPlaceholderText(/Search by name/), 'cos');
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByPlaceholderText(/Search by name/)).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
  });

  it('lists the five sorts and picks one', async () => {
    const onChange = vi.fn();
    render(<Harness initial={EMPTY_FILTER} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /Sort:/ }));
    const items = screen.getAllByRole('menuitemradio').map((i) => i.textContent);
    expect(items).toEqual([
      'Newest first',
      'Oldest first',
      'Largest amount',
      'Smallest amount',
      'Title A–Z',
    ]);
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Largest amount' }));
    expect(onChange).toHaveBeenCalledWith({ ...EMPTY_FILTER, sort: 'largest' });
    expect(screen.getByRole('button', { name: 'Sort: Largest amount' })).toBeInTheDocument();
  });

  it('switches Side', async () => {
    const onChange = vi.fn();
    render(<Harness initial={EMPTY_FILTER} onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Income' }));
    expect(onChange).toHaveBeenCalledWith({ ...EMPTY_FILTER, side: 'income' });
  });

  it('Reset clears everything but Sort', async () => {
    const onChange = vi.fn();
    render(
      <Harness
        initial={{ ...EMPTY_FILTER, search: 'x', side: 'expense', sort: 'oldest' }}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(onChange).toHaveBeenCalledWith({ ...EMPTY_FILTER, sort: 'oldest' });
  });

  it('shows Reset for a Side alone but not for a Sort alone', () => {
    const { unmount } = render(<Harness initial={{ ...EMPTY_FILTER, side: 'income' }} />);
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
    unmount();
    render(<Harness initial={{ ...EMPTY_FILTER, sort: 'title' }} />);
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
  });

  it('labels the Date range button for both, one-sided and no dates', () => {
    const labels = [
      [{ from: date('2026-12-01'), to: date('2026-12-10') }, 'Dec 1, 2026 – Dec 10, 2026'],
      [{ from: date('2026-12-01'), to: null }, 'From Dec 1, 2026'],
      [{ from: null, to: date('2026-12-10') }, 'Until Dec 10, 2026'],
    ] as const;
    for (const [dates, label] of labels) {
      const { unmount } = render(<Harness initial={{ ...EMPTY_FILTER, ...dates }} />);
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
      unmount();
    }
  });

  it('applies and clears a range from the dialog', async () => {
    const onChange = vi.fn();
    render(<Harness initial={EMPTY_FILTER} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Date range' }));
    const dialog = screen.getByRole('dialog', { name: 'Date range' });
    await userEvent.type(within(dialog).getByLabelText('From'), '2026-12-01');
    await userEvent.type(within(dialog).getByLabelText('To'), '2026-12-10');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...EMPTY_FILTER,
      from: '2026-12-01',
      to: '2026-12-10',
    });
    expect(screen.queryByRole('dialog')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Dec 1, 2026 – Dec 10, 2026' }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onChange).toHaveBeenLastCalledWith(EMPTY_FILTER);
  });

  it('keeps Apply off while From is after To', async () => {
    render(
      <Harness initial={{ ...EMPTY_FILTER, from: date('2026-12-10'), to: date('2026-12-01') }} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Dec 10, 2026 – Dec 1, 2026' }));
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
  });

  it('shows one chip per filter; the x removes only it, the body opens filters', async () => {
    const onOpen = vi.fn();
    const filter: EntryFilter = {
      ...EMPTY_FILTER,
      search: 'cos',
      categoryIds: [food],
      accountIds: [acc],
      currencies: [cad],
    };
    const onChange = vi.fn();
    render(
      <EntryFilterBar
        filter={filter}
        moreFiltersCount={3}
        names={names}
        onChange={onChange}
        onOpenFilters={onOpen}
      />,
    );
    expect(screen.getAllByRole('button', { name: /^Remove filter: / })).toHaveLength(4);
    await userEvent.click(
      screen.getByRole('button', { name: 'Filter: Search: cos. Open filters' }),
    );
    expect(onOpen).toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove filter: Accounts: Chequing' }),
    );
    expect(onChange).toHaveBeenCalledWith({ ...filter, accountIds: [] });
  });
});

describe('EntryFilterBar chips and slot', () => {
  it('opens the Date range dialog from the Dates chip, not the panel (D21)', async () => {
    const onOpen = vi.fn();
    render(
      <EntryFilterBar
        filter={{ ...EMPTY_FILTER, from: date('2026-12-01'), search: 'x' }}
        moreFiltersCount={0}
        names={names}
        onChange={vi.fn()}
        onOpenFilters={onOpen}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Filter: Dates: From Dec 1, 2026. Change dates' }),
    );
    expect(screen.getByRole('dialog', { name: 'Date range' })).toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('returns focus to the Date range button when the dialog closes', async () => {
    render(<Harness initial={EMPTY_FILTER} />);
    const opener = screen.getByRole('button', { name: 'Date range' });
    await userEvent.click(opener);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('swaps the toolbar rows for the replacement and hides the toolbar from keys (D26)', () => {
    const base = {
      filter: EMPTY_FILTER,
      moreFiltersCount: 0,
      names,
      onChange: vi.fn(),
      onOpenFilters: vi.fn(),
    };
    const { rerender } = render(<EntryFilterBar {...base} />);
    expect(screen.getByRole('button', { name: 'More filters' })).toBeVisible();
    rerender(<EntryFilterBar {...base} replacement={<p>Bar</p>} />);
    expect(screen.getByText('Bar')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'More filters' })).toBeNull();
    const hidden = screen.getByRole('button', { name: 'More filters', hidden: true });
    // The toolbar stays in the slot, hidden, so it keeps the height; the bar lies over it.
    expect(hidden.closest('[data-slot="toolbar"]')).toHaveClass('invisible');
    expect(screen.getByText('Bar').closest('[data-slot="toolbar-replacement"]')).toHaveClass(
      'absolute',
      'inset-0',
    );
    rerender(<EntryFilterBar {...base} />);
    expect(screen.getByRole('button', { name: 'More filters' })).toBeVisible();
  });
});

describe('the "Taxed only" chip', () => {
  it('comes last, and its x turns only that choice off', async () => {
    const filter: EntryFilter = { ...EMPTY_FILTER, currencies: [cad], taxedOnly: true };
    const onChange = vi.fn();
    render(<Harness initial={filter} onChange={onChange} />);
    const chips = screen.getAllByRole('button', { name: /^Remove filter: / });
    expect(chips.at(-1)).toHaveAccessibleName('Remove filter: Taxed only');
    await userEvent.click(screen.getByRole('button', { name: 'Remove filter: Taxed only' }));
    expect(onChange).toHaveBeenCalledWith({ ...filter, taxedOnly: false });
  });
});

describe('filterChips labels', () => {
  const labelsOf = (f: Partial<EntryFilter>) =>
    filterChips({ ...EMPTY_FILTER, ...f }, names).map((c) => c.label);

  it('names each kind', () => {
    expect(
      labelsOf({
        from: date('2026-12-01'),
        categoryIds: [food],
        notTheseCategories: true,
        subcategoryIds: [food],
        noSubcategory: true,
        minAmount: '5',
        maxAmount: '9',
        directions: ['inflow', 'outflow'],
        types: ['balance-correction'],
      }),
    ).toEqual([
      'Dates: From Dec 1, 2026',
      'Not: Food',
      'Subcategories: Food',
      'No subcategory',
      'Amount: 5 – 9',
      'Direction: Money in, Money out',
      'Type: Balance correction',
    ]);
    expect(labelsOf({ to: date('2026-12-10') })).toEqual(['Dates: Until Dec 10, 2026']);
    expect(labelsOf({ from: date('2026-12-01'), to: date('2026-12-10') })).toEqual([
      'Dates: Dec 1, 2026 \u2013 Dec 10, 2026',
    ]);
    expect(labelsOf({ minAmount: '5' })).toEqual(['Amount: from 5']);
    expect(labelsOf({ maxAmount: '9' })).toEqual(['Amount: up to 9']);
  });

  it('shows one Budget chip with the names and "No budget", and removing it clears both', () => {
    const f = { ...EMPTY_FILTER, budgetIds: [trip], noBudget: true };
    const [chip] = filterChips(f, names);
    expect(chip?.label).toBe('Budget: Trip, No budget');
    expect(chip?.remove(f)).toEqual(EMPTY_FILTER);
    expect(labelsOf({ noBudget: true })).toEqual(['Budget: No budget']);
  });

  it('shows Goal, Loan and Loan type chips; removing one clears its names and "none"', () => {
    const g = { ...EMPTY_FILTER, goalIds: [goal], noGoal: true };
    expect(filterChips(g, names)[0]?.label).toBe('Goal: Car, No goal');
    expect(filterChips(g, names)[0]?.remove(g)).toEqual(EMPTY_FILTER);
    const l = { ...EMPTY_FILTER, loanIds: [loan], noLoan: true };
    expect(filterChips(l, names)[0]?.label).toBe('Loan: Sam, No loan');
    expect(filterChips(l, names)[0]?.remove(l)).toEqual(EMPTY_FILTER);
    expect(labelsOf({ noLoan: true })).toEqual(['Loan: No loan']);
    expect(labelsOf({ types: ['loan'] })).toEqual(['Type: Loan']);
  });

  it('says which typed bound is not used, and each × clears only its own', () => {
    const f = { ...EMPTY_FILTER, minAmount: '5', maxAmount: ' 1.2.3 ', accountIds: [acc] };
    const chips = filterChips(f, names);
    expect(chips.map((c) => c.label)).toEqual([
      'Amount: from 5',
      'Maximum not used: 1.2.3',
      'Accounts: Chequing',
    ]);
    expect(chips[0]?.remove(f)).toEqual({ ...f, minAmount: '' });
    expect(chips[1]?.remove(f)).toEqual({ ...f, maxAmount: '' });
    expect(labelsOf({ minAmount: 'x', maxAmount: 'y' })).toEqual([
      'Minimum not used: x',
      'Maximum not used: y',
    ]);
    expect(labelsOf({ minAmount: ' ', maxAmount: '' })).toEqual([]);
  });

  it('clears both bounds from the Amount chip that names both', () => {
    const f = { ...EMPTY_FILTER, minAmount: '5', maxAmount: '9' };
    expect(filterChips(f, names)[0]?.remove(f)).toEqual(EMPTY_FILTER);
  });

  it('drops the Subcategory choices when its Category chip is removed', () => {
    const f = { ...EMPTY_FILTER, categoryIds: [food], subcategoryIds: [food], noSubcategory: true };
    const chip = filterChips(f, names)[0];
    expect(chip?.remove(f)).toEqual(EMPTY_FILTER);
  });
});
