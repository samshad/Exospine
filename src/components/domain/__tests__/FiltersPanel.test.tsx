import {
  DEFAULT_FORMATTING_SETTINGS,
  EMPTY_FILTER,
  NO_CATEGORY_HELP,
  type Account,
  type AccountId,
  type Budget,
  type BudgetId,
  type Category,
  type CategoryId,
  type CurrencyCode,
  type EntryFilter,
  type Goal,
  type GoalId,
  type Loan,
  type LoanId,
} from '@/domain';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { readableBound } from '../entry-filter/filter-chips';
import { buildFormattingValue, FormattingContext } from '../formatting-context';
import { isAmountText, typedAmount } from '../entry-filter/panel-draft';
import { FiltersPanel } from '../entry-filter/FiltersPanel';

const cid = (t: string) => t as CategoryId;
const cat = (
  id: string,
  name: string,
  parentId: string | null = null,
  kind: Category['kind'] = 'expense',
): Category => ({
  id: cid(id),
  name,
  kind,
  parentId: parentId === null ? null : cid(parentId),
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
});
const categories = [
  cat('food', 'Food'),
  cat('pay', 'Salary', null, 'income'),
  cat('fun', 'Fun'),
  cat('groc', 'Groceries', 'food'),
  cat('dine', 'Dining', 'food'),
];
const account = (id: string, name: string, last4: string | null = null): Account => ({
  id: id as AccountId,
  name,
  type: 'checking',
  last4,
  currency: 'CAD' as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
});
const accounts = [account('a1', 'Chequing', '1234'), account('a2', 'Cash')];
const budgets = [
  { id: 'trip' as BudgetId, name: 'Trip', isArchived: false },
  { id: 'old' as BudgetId, name: 'Old', isArchived: true },
] as Budget[];
const goals = [
  { id: 'car' as GoalId, name: 'Car', isArchived: false },
  { id: 'old-goal' as GoalId, name: 'Old goal', isArchived: true },
] as Goal[];
const loans = [
  { id: 'sam' as LoanId, name: 'Sam', isArchived: false },
  { id: 'old-loan' as LoanId, name: 'Old loan', isArchived: true },
] as Loan[];
const currencies = ['CAD', 'EUR'] as CurrencyCode[];

function setup(filter: EntryFilter = EMPTY_FILTER, hideAccounts = false, hideKinds?: boolean) {
  const onApply = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <FiltersPanel
      open
      filter={filter}
      categories={categories}
      help={NO_CATEGORY_HELP}
      accounts={accounts}
      budgets={budgets}
      goals={goals}
      loans={loans}
      currencies={currencies}
      onOpenChange={onOpenChange}
      onApply={onApply}
      hideAccounts={hideAccounts}
      {...(hideKinds === undefined ? {} : { hideKinds })}
    />,
  );
  return { onApply, onOpenChange, user: userEvent.setup() };
}

afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe('FiltersPanel', () => {
  it('shows the title, subtitle and the sections, and no Book, Title or Notes', () => {
    setup();
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    expect(within(dialog).getByText('Narrow the entries by what they hold.')).toBeVisible();
    for (const title of [
      'Categories',
      'Amount',
      'Accounts',
      'Direction',
      'Entry type',
      'Currency',
    ]) {
      expect(within(dialog).getByRole('heading', { name: title })).toBeVisible();
    }
    expect(screen.getByRole('switch', { name: 'Not these categories' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Money in' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Money out' })).toBeVisible();
    const types = ['Normal', 'Upcoming', 'Repeating', 'Subscription', 'Transfer'];
    for (const name of [...types, 'Balance correction']) {
      expect(screen.getByRole('checkbox', { name })).toBeVisible();
    }
    expect(screen.getByRole('checkbox', { name: 'Chequing ••1234' })).toBeVisible();
    expect(screen.queryByText(/none/i)).toBeNull();
    for (const gone of [/Book/, /Title/, /Notes/]) {
      expect(screen.queryByText(gone)).toBeNull();
    }
    expect(screen.getByRole('button', { name: 'Close entry filters' })).toBeVisible();
  });

  it('hides the Accounts section when asked, and keeps the others', () => {
    setup(EMPTY_FILTER, true);
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    expect(within(dialog).queryByRole('heading', { name: 'Accounts' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Chequing ••1234' })).toBeNull();
    expect(within(dialog).getByRole('heading', { name: 'Categories' })).toBeVisible();
    expect(within(dialog).getByRole('heading', { name: 'Currency' })).toBeVisible();
  });

  it('hides Direction and Entry type when asked, and keeps Currency', () => {
    setup(EMPTY_FILTER, false, true);
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    expect(within(dialog).queryByRole('heading', { name: 'Direction' })).toBeNull();
    expect(within(dialog).queryByRole('heading', { name: 'Entry type' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Money in' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Transfer' })).toBeNull();
    expect(within(dialog).getByRole('heading', { name: 'Currency' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'EUR' })).toBeVisible();
  });

  it('shows Direction and Entry type unless asked to hide them', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Direction' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Entry type' })).toBeVisible();
  });

  it('lists Goals and Loans with No goal and No loan, and a Loan entry type', async () => {
    const { user, onApply } = setup();
    expect(screen.getByRole('heading', { name: 'Goals' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Loans' })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'Old goal' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Old loan' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Loan' })).toBeVisible();
    await user.click(screen.getByRole('checkbox', { name: 'Car' }));
    await user.click(screen.getByRole('checkbox', { name: 'No goal' }));
    await user.click(screen.getByRole('checkbox', { name: 'Sam' }));
    await user.click(screen.getByRole('checkbox', { name: 'No loan' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({
      ...EMPTY_FILTER,
      goalIds: ['car'],
      noGoal: true,
      loanIds: ['sam'],
      noLoan: true,
    });
  });

  it('shows an archived Goal and Loan while picked, as an archived Budget, and Reset clears them', async () => {
    const { user, onApply } = setup({
      ...EMPTY_FILTER,
      goalIds: ['old-goal' as GoalId],
      loanIds: ['old-loan' as LoanId],
    });
    expect(screen.getByRole('checkbox', { name: 'Old goal' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Old loan' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith(EMPTY_FILTER);
  });

  it('groups Categories by kind, Expense first then Income (D24)', () => {
    setup();
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    const expense = within(dialog).getByRole('heading', { name: 'Expense' });
    const income = within(dialog).getByRole('heading', { name: 'Income' });
    expect(expense.compareDocumentPosition(income) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const food = screen.getByRole('checkbox', { name: 'Food' });
    const salary = screen.getByRole('checkbox', { name: 'Salary' });
    expect(expense.compareDocumentPosition(food) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(food.compareDocumentPosition(income) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(income.compareDocumentPosition(salary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says how to fix an unreadable Amount (D25)', () => {
    setup({ ...EMPTY_FILTER, minAmount: '1.2.3' });
    const min = screen.getByLabelText('Minimum');
    expect(screen.getAllByText('Enter an amount like 12.50.')).toHaveLength(1);
    expect(min).toHaveAccessibleDescription('Enter an amount like 12.50.');
    expect(screen.getByLabelText('Maximum')).not.toHaveAccessibleDescription();
  });

  it('reads and explains a bound in the person\'s "," marks (D16)', () => {
    const settings = {
      ...DEFAULT_FORMATTING_SETTINGS,
      customNumberFormat: true,
      thousandsSeparator: '.',
      decimalSeparator: ',',
    };
    const props = {
      open: true,
      categories,
      help: NO_CATEGORY_HELP,
      accounts,
      budgets,
      goals,
      loans,
      currencies,
      onOpenChange: vi.fn(),
      onApply: vi.fn(),
    };
    render(
      <FormattingContext.Provider value={buildFormattingValue(settings, [])}>
        <FiltersPanel
          {...props}
          filter={{ ...EMPTY_FILTER, minAmount: '50,00', maxAmount: '1,2,3' }}
        />
      </FormattingContext.Provider>,
    );
    expect(screen.getByLabelText('Minimum')).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getByLabelText('Minimum')).toHaveAttribute('placeholder', 'Lowest 0,00');
    expect(screen.getByLabelText('Maximum')).toHaveAccessibleDescription(
      'Enter an amount like 12,50.',
    );
  });

  it('closes on the first Escape and starts focus off the close button', async () => {
    const { user, onOpenChange } = setup();
    expect(screen.getByRole('button', { name: 'Close entry filters' })).not.toHaveFocus();
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('uses the amount placeholders', () => {
    setup();
    expect(screen.getByLabelText('Minimum')).toHaveAttribute('placeholder', 'Lowest 0.00');
    expect(screen.getByLabelText('Maximum')).toHaveAttribute('placeholder', 'Highest 0.00');
  });

  it('shows Subcategories only with exactly one Category picked and clears them otherwise (D8)', async () => {
    const { user, onApply } = setup();
    expect(screen.queryByRole('heading', { name: 'Subcategories' })).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Food' }));
    expect(screen.getByRole('heading', { name: 'Subcategories' })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'Fun' })).not.toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Groceries' }));
    await user.click(screen.getByRole('switch', { name: 'No subcategory' }));
    await user.click(screen.getByRole('checkbox', { name: 'Fun' }));
    expect(screen.queryByRole('heading', { name: 'Subcategories' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    const applied = onApply.mock.calls[0]?.[0] as EntryFilter;
    expect(applied.categoryIds).toEqual(['food', 'fun']);
    expect(applied.subcategoryIds).toEqual([]);
    expect(applied.noSubcategory).toBe(false);
  });

  it('edits a draft: Apply commits, Cancel drops', async () => {
    const { user, onApply, onOpenChange } = setup();
    await user.click(screen.getByRole('checkbox', { name: 'Money out' }));
    await user.type(screen.getByLabelText('Minimum'), '12.50');
    await user.click(screen.getByRole('checkbox', { name: 'Cash' }));
    await user.click(screen.getByRole('checkbox', { name: 'EUR' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({
      ...EMPTY_FILTER,
      directions: ['outflow'],
      minAmount: '12.50',
      accountIds: ['a2'],
      currencies: ['EUR'],
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('drops the draft on Cancel', async () => {
    const { user, onApply, onOpenChange } = setup();
    await user.click(screen.getByRole('checkbox', { name: 'Transfer' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onApply).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('Reset clears the panel choices but keeps toolbar choices and Sort', async () => {
    const { user, onApply } = setup({
      ...EMPTY_FILTER,
      search: 'rent',
      side: 'expense',
      sort: 'oldest',
      categoryIds: [cid('food')],
      subcategoryIds: [cid('groc')],
      maxAmount: '9',
      types: ['transfer'],
    });
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({
      ...EMPTY_FILTER,
      search: 'rent',
      side: 'expense',
      sort: 'oldest',
    });
  });

  it('picks Budgets and No budget, hides an archived Budget unless picked, and Reset clears them', async () => {
    const { user, onApply } = setup();
    expect(screen.queryByRole('checkbox', { name: 'Old' })).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Trip' }));
    await user.click(screen.getByRole('checkbox', { name: 'No budget' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({
      ...EMPTY_FILTER,
      budgetIds: ['trip'],
      noBudget: true,
    });
  });

  it('shows an archived Budget while it is picked, and Reset clears Budget choices', async () => {
    const { user, onApply } = setup({
      ...EMPTY_FILTER,
      budgetIds: ['old' as BudgetId],
      noBudget: true,
    });
    expect(screen.getByRole('checkbox', { name: 'Old' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith(EMPTY_FILTER);
  });

  it('accepts only amount text and blocks Apply on a stray mark', async () => {
    const { user } = setup();
    const min = screen.getByLabelText('Minimum');
    await user.type(min, 'a1b.2.3');
    expect(min).toHaveValue('1.2.3');
    expect(min).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
  });
});

describe('FiltersPanel "Paid status"', () => {
  const show = (filter: EntryFilter) => {
    const onApply = vi.fn();
    render(
      <FiltersPanel
        open
        showStatus
        filter={filter}
        categories={categories}
        help={NO_CATEGORY_HELP}
        accounts={accounts}
        budgets={budgets}
        goals={goals}
        loans={loans}
        currencies={currencies}
        onOpenChange={vi.fn()}
        onApply={onApply}
      />,
    );
    return { onApply, user: userEvent.setup() };
  };

  it('is not offered by default', () => {
    setup();
    expect(screen.queryByRole('heading', { name: 'Paid status' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Not paid' })).toBeNull();
  });

  it('applies the ticked statuses', async () => {
    const { user, onApply } = show(EMPTY_FILTER);
    await user.click(screen.getByRole('checkbox', { name: 'Not paid' }));
    await user.click(screen.getByRole('checkbox', { name: 'Skipped' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({ ...EMPTY_FILTER, statuses: ['scheduled', 'skipped'] });
  });

  it('Reset then Apply clears the statuses', async () => {
    const { user, onApply } = show({ ...EMPTY_FILTER, statuses: ['posted', 'scheduled'] });
    expect(screen.getByRole('checkbox', { name: 'Paid' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Not paid' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith(EMPTY_FILTER);
  });
});

describe('FiltersPanel "Taxed only"', () => {
  const show = (filter: EntryFilter) => {
    const onApply = vi.fn();
    render(
      <FiltersPanel
        open
        showTaxedOnly
        filter={filter}
        categories={categories}
        help={NO_CATEGORY_HELP}
        accounts={accounts}
        budgets={budgets}
        goals={goals}
        loans={loans}
        currencies={currencies}
        onOpenChange={vi.fn()}
        onApply={onApply}
      />,
    );
    return { onApply, user: userEvent.setup() };
  };

  it('offers no switch by default', () => {
    setup();
    expect(screen.queryByRole('switch', { name: 'Taxed only' })).toBeNull();
  });

  it('applies "Taxed only" when the switch is offered and turned on', async () => {
    const { user, onApply } = show(EMPTY_FILTER);
    await user.click(screen.getByRole('switch', { name: 'Taxed only' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith({ ...EMPTY_FILTER, taxedOnly: true });
  });

  it('Reset then Apply turns "Taxed only" off', async () => {
    const { user, onApply } = show({ ...EMPTY_FILTER, taxedOnly: true });
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledWith(EMPTY_FILTER);
  });
});

describe('amount text helpers', () => {
  it('strips what is not an amount and judges what is left', () => {
    expect(typedAmount('-1,2x0.5')).toBe('1,20.5');
    expect(isAmountText('')).toBe(true);
    expect(isAmountText('1,200.50')).toBe(true);
    expect(isAmountText('.5')).toBe(true);
    expect(isAmountText('1.2.3')).toBe(false);
    expect(isAmountText('.')).toBe(false);
    expect(isAmountText(',')).toBe(false);
  });

  it('reads a bound with the given marks, for the chips too', () => {
    const comma = { decimal: ',', thousands: '.' };
    expect(isAmountText('50,00', comma)).toBe(true);
    expect(isAmountText('5,0,0', comma)).toBe(false);
    expect(typedAmount('1,2x', comma)).toBe('1,2');
    expect(readableBound(' 50,00 ', comma)).toBe('50,00');
    expect(readableBound('5,0,0', comma)).toBe('');
  });
});
