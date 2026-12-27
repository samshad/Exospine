import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { PlanningCard, type PlanningCardPage } from '../PlanningCard';

function setup(page: Partial<PlanningCardPage> = {}, hideWhenEmpty = false) {
  const retry = vi.fn();
  const view = render(
    <MemoryRouter>
      <PlanningCard
        title="Budgets"
        link={{ to: '/plan', text: 'Open Plan' }}
        page={{ status: 'ready', retry, empty: null, more: 2, ...page }}
        loadFailedText="Could not load Budgets."
        hideWhenEmpty={hideWhenEmpty}
      >
        <p>The rows</p>
      </PlanningCard>
    </MemoryRouter>,
  );
  return { retry, view };
}

describe('PlanningCard', () => {
  it('reserves a blank while loading, or nothing under hideWhenEmpty', () => {
    const { view } = setup({ status: 'loading' });
    expect(screen.queryByRole('region')).toBeNull();
    expect(view.container.querySelector('.h-24')).not.toBeNull();
    view.unmount();
    const hidden = setup({ status: 'loading' }, true);
    expect(hidden.view.container.querySelector('.h-24')).toBeNull();
    expect(hidden.view.container).toBeEmptyDOMElement();
  });

  it('shows the rows and "+N more in Plan" to Plan when ready', () => {
    setup();
    expect(screen.getByText('The rows')).toBeVisible();
    expect(screen.getByRole('link', { name: '+2 more in Plan' })).toHaveAttribute('href', '/plan');
  });

  it('shows the empty text, or hides the card under hideWhenEmpty', () => {
    const { view } = setup({ empty: 'Nothing pinned.', more: 0 });
    expect(screen.getByText('Nothing pinned.')).toBeVisible();
    view.unmount();
    const hidden = setup({ empty: 'Nothing pinned.' }, true);
    expect(hidden.view.container).toBeEmptyDOMElement();
  });

  it('shows its own load error with Retry, even under hideWhenEmpty, and no overflow', async () => {
    const { retry } = setup({ status: 'error' }, true);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load Budgets.');
    expect(screen.queryByText('The rows')).toBeNull();
    expect(screen.queryByRole('link', { name: '+2 more in Plan' })).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
