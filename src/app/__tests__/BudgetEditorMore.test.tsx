import { categorySeed, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CategoryId, CivilDate } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const food = (overrides = {}) =>
  budgetStatement(
    testBudget({
      id: 'food' as BudgetId,
      name: 'Food',
      startDate: '2026-12-01' as CivilDate,
      ...overrides,
    }),
  );

function setup(path: string, seed = [food()]) {
  const c = controlledStart([...ONBOARDED, ...seed]);
  renderApp({ path, start: c.start });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

const more = () => screen.getByRole('button', { name: /^More options/ });
const open = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(more());
};

describe('Budget editor counting switches (story 27)', () => {
  it('has three switches, all off, with the Loan note', async () => {
    setup('/plan/budgets/new', []);
    await screen.findByRole('dialog', { name: 'New budget' });
    for (const name of [
      'Goal contributions and purchases',
      'Loan entries',
      'Balance corrections',
    ]) {
      expect(screen.getByRole('switch', { name })).not.toBeChecked();
    }
    expect(screen.getByText('Loan payments marked Count as Spending always count.')).toBeVisible();
  });

  it('shows a switched-on counting rule in the More options summary', async () => {
    const user = setup('/plan/budgets/new', []);
    await screen.findByRole('dialog', { name: 'New budget' });
    await user.click(screen.getByRole('switch', { name: 'Loan entries' }));
    expect(more()).toHaveTextContent('Loan entries included');
  });

  it('opens a saved Budget with its switches on', async () => {
    setup('/plan/budgets/food/edit', [food({ countGoalDeposits: true })]);
    await screen.findByRole('dialog', { name: 'Edit budget' });
    expect(screen.getByRole('switch', { name: 'Goal contributions and purchases' })).toBeChecked();
    expect(more()).toHaveTextContent('Goal contributions and purchases included');
  });
});

describe('Budget editor More options (stories 28, 29, 37)', () => {
  it('is folded, summarised as Using defaults, and opens to the three options (story 28)', async () => {
    const user = setup('/plan/budgets/new', []);
    await screen.findByRole('dialog', { name: 'New budget' });
    expect(more()).toHaveTextContent('Using defaults');
    expect(more()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('radiogroup', { name: 'Tracking mode' })).toBeNull();
    await open(user);
    expect(more()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('radiogroup', { name: 'Tracking mode' })).toBeVisible();
    expect(screen.getByText('Accent color')).toBeVisible();
    expect(screen.getByRole('switch', { name: 'Show on Overview' })).toBeVisible();
  });

  it('starts with Show on Overview on and names it in the summary when off (story 37)', async () => {
    const user = setup('/plan/budgets/new', []);
    await screen.findByRole('dialog', { name: 'New budget' });
    await open(user);
    const overview = screen.getByRole('switch', { name: 'Show on Overview' });
    expect(overview).toBeChecked();
    await user.click(overview);
    expect(more()).toHaveTextContent('Not on Overview');
  });

  it('names a picked accent colour in the summary (story 28)', async () => {
    const user = setup('/plan/budgets/new', []);
    await screen.findByRole('dialog', { name: 'New budget' });
    await open(user);
    const swatches = screen.getByRole('group', { name: 'Colour' });
    const [, preset] = within(swatches).getAllByRole('button');
    if (preset === undefined) throw new Error('no preset swatch');
    await user.click(preset);
    expect(more()).toHaveTextContent('Custom color');
  });

  it('lets a new Budget go Manual, which hides the categories (stories 24, 28)', async () => {
    const user = setup('/plan/budgets/new', []);
    await screen.findByRole('dialog', { name: 'New budget' });
    expect(screen.getByRole('radiogroup', { name: 'Categories' })).toBeVisible();
    await open(user);
    expect(screen.queryByText("Tracking mode can't change after the budget is made.")).toBeNull();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Tracking mode' })).getByRole('radio', {
        name: 'Manual',
      }),
    );
    expect(more()).toHaveTextContent('Manual budget');
    expect(screen.queryByRole('radiogroup', { name: 'Categories' })).toBeNull();
  });

  it('locks Tracking mode on a saved Budget, with the note (story 29)', async () => {
    const user = setup('/plan/budgets/food/edit');
    await screen.findByRole('dialog', { name: 'Edit budget' });
    await open(user);
    expect(screen.getByText("Tracking mode can't change after the budget is made.")).toBeVisible();
    const automatic = within(screen.getByRole('radiogroup', { name: 'Tracking mode' })).getByRole(
      'radio',
      { name: 'Manual' },
    );
    expect(automatic).toBeDisabled();
  });
});

describe('Budget editor Manage buttons (story 30)', () => {
  it('archives from the editor with an Undo toast and closes', async () => {
    const user = setup('/plan/budgets/food/edit');
    await screen.findByRole('dialog', { name: 'Edit budget' });
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('Food archived')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit budget' })).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Food')).toBeVisible();
  });

  it('restores an archived Budget from the editor', async () => {
    const user = setup('/plan/budgets/food/edit', [food({ isArchived: true })]);
    await screen.findByRole('dialog', { name: 'Edit budget' });
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Food restored')).toBeVisible();
  });

  it('has no Archive on a new Budget and no Category Limits button yet', async () => {
    setup('/plan/budgets/new', []);
    await screen.findByRole('dialog', { name: 'New budget' });
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Category Limits/ })).toBeNull();
  });

  it('asks to discard unsaved edits before opening the limits page (§10 item 12)', async () => {
    const user = setup('/plan/budgets/food/edit');
    await screen.findByRole('dialog', { name: 'Edit budget' });
    await user.type(screen.getByLabelText('Budget name'), ' extra');
    await user.click(screen.getByRole('link', { name: 'Category Limits (0)' }));
    expect(await screen.findByText('You have unsaved changes in this budget.')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Category limits' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(await screen.findByRole('heading', { name: 'Category limits' })).toBeVisible();
  });

  it('counts the saved limits in the Category Limits button (03 line 670)', async () => {
    setup('/plan/budgets/food/edit', [
      ...categorySeed([testCategory({ id: 'zf' as CategoryId, name: 'Zed Food' })]),
      food(),
      {
        sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
          VALUES ('food', 'zf', 1000, NULL, 0)`,
        params: [],
      },
    ]);
    expect(await screen.findByRole('link', { name: 'Category Limits (1)' })).toBeVisible();
  });

  it('shows Category Limits (0) on a saved Budget and links to its limits page', async () => {
    setup('/plan/budgets/food/edit');
    await screen.findByRole('dialog', { name: 'Edit budget' });
    expect(screen.getByRole('link', { name: 'Category Limits (0)' })).toHaveAttribute(
      'href',
      '/plan/budgets/food/limits',
    );
  });
});
