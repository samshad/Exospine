import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

describe('SettingsPlanCard (story 109)', () => {
  it('shows the Plan card texts and a Remaining default', async () => {
    renderApp({ path: '/settings', seed: ONBOARDED });
    expect(await screen.findByRole('heading', { name: 'Plan' })).toBeInTheDocument();
    expect(screen.getByText('Saved on this device only')).toBeInTheDocument();
    expect(screen.getByText('Show total spent instead of remaining amount.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Show total spent on Budgets' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it('writes the same device preference the Budgets pages read, and flashes Saved', async () => {
    const user = userEvent.setup();
    const base = memoryStart([...ONBOARDED, budgetStatement(testBudget())]);
    let opened: Awaited<ReturnType<typeof base>> | undefined;
    const shared = async () => (opened ??= await base());

    const settings = renderApp({ path: '/settings', start: shared });
    const toggle = await screen.findByRole('switch', { name: 'Show total spent on Budgets' });
    await user.click(toggle);
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    settings.unmount();

    const manage = renderApp({ path: '/plan/budgets', start: shared });
    expect(await screen.findByRole('radio', { name: 'Spent' })).toBeChecked();
    manage.unmount();

    renderApp({ path: '/plan', start: shared });
    expect(await screen.findByText(/spent of/)).toBeInTheDocument();
  });

  it('has a second switch for Goals: Remaining by default, writes saved, flashes Saved, persists (story 53)', async () => {
    const user = userEvent.setup();
    const base = memoryStart([...ONBOARDED]);
    let opened: Awaited<ReturnType<typeof base>> | undefined;
    const shared = async () => (opened ??= await base());

    const first = renderApp({ path: '/settings', start: shared });
    expect(
      await screen.findByText('Show total saved instead of remaining target.'),
    ).toBeInTheDocument();
    const toggle = await screen.findByRole('switch', { name: 'Show total saved on Goals' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: 'Show total spent on Budgets' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await user.click(toggle);
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Show total spent on Budgets' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    first.unmount();

    renderApp({ path: '/settings', start: shared });
    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Show total saved on Goals' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
    });
  });
});
