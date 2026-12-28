import { entrySeed, testEntry } from '@/db/testing';
import type { EntryId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

vi.mock('@/features/budgets', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  BudgetsCard: ({ hideWhenEmpty }: { hideWhenEmpty: boolean }) => (
    <p data-testid="budgets-card">{hideWhenEmpty ? 'hidden-when-empty' : 'shown-when-empty'}</p>
  ),
}));

describe('Overview layout', () => {
  it('orders the header, then the main column, then the side column', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    const title = await screen.findByRole('heading', { name: 'Your Money Overview' });
    const balances = await screen.findByRole('heading', { name: 'Balances' });
    const side = await screen.findByTestId('budgets-card');
    expect(title.compareDocumentPosition(balances) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(balances.compareDocumentPosition(side) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('wraps to one column and splits into two columns from 992 px, with no 720 px cap', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Balances' });
    const grid = screen.getByTestId('budgets-card').parentElement?.parentElement;
    expect(grid).toHaveClass(
      'grid',
      'grid-cols-1',
      'min-[992px]:grid-cols-[minmax(0,62fr)_minmax(0,38fr)]',
    );
    expect(grid?.className).not.toMatch(/max-w-\[720px\]/);
    expect(grid?.firstElementChild).toHaveClass('min-[992px]:col-span-2', 'empty:hidden');
  });

  it('reserves no space while the stubs render nothing', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Balances' });
    const grid = screen.getByTestId('budgets-card').parentElement?.parentElement;
    expect(grid?.firstElementChild).toBeEmptyDOMElement();
  });

  it('hands the welcome mode to the cards as hideWhenEmpty', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Balances' });
    expect(await screen.findByText('hidden-when-empty')).toBeInTheDocument();
    expect(screen.queryByText('shown-when-empty')).not.toBeInTheDocument();
  });

  it('lets cards show their empty text once the Ledger has an Entry', async () => {
    const seed = [...ONBOARDED, ...entrySeed([testEntry({ id: 'e1' as EntryId, title: 'Milk' })])];
    renderApp({ path: '/overview', seed });
    await screen.findByText('Milk');
    expect(screen.getByText('shown-when-empty')).toBeInTheDocument();
    expect(screen.queryByText('hidden-when-empty')).not.toBeInTheDocument();
  });

  it('keeps the slots rendering when the Overview itself fails to load', async () => {
    const controlled = controlledStart(ONBOARDED);
    controlled.control.failReads = /FROM books/;
    renderApp({ start: controlled.start });
    expect(await screen.findByText('Could not load the Overview.')).toBeInTheDocument();
    expect(screen.getByTestId('budgets-card')).toHaveTextContent('hidden-when-empty');
  });
});
