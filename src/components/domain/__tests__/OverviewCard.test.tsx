import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { OverviewCard } from '../OverviewCard';

function setup(props: Partial<Parameters<typeof OverviewCard>[0]> = {}) {
  render(
    <MemoryRouter>
      <OverviewCard title="Budgets" {...props}>
        <p>The rows</p>
      </OverviewCard>
    </MemoryRouter>,
  );
}

describe('OverviewCard', () => {
  it('is a region named by its title and holds the rows', () => {
    setup();
    const region = screen.getByRole('region', { name: 'Budgets' });
    expect(region).toHaveTextContent('The rows');
    expect(screen.getByRole('heading', { level: 2, name: 'Budgets' })).toBeVisible();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows the link beside the title and the overflow link after the rows', () => {
    setup({
      link: { to: '/plan', text: 'Open Plan →' },
      overflow: { to: '/plan', text: '+2 more in Plan' },
    });
    const region = screen.getByRole('region', { name: 'Budgets' });
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Open Plan →', '+2 more in Plan']);
    expect(region).toContainElement(links[1] ?? null);
    const heading = screen.getByRole('heading', { level: 2, name: 'Budgets' });
    expect(links[0]?.parentElement).toBe(heading.parentElement);
    const rows = screen.getByText('The rows');
    expect(rows.compareDocumentPosition(links[1] as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(links[1]).toHaveAttribute('href', '/plan');
  });

  it('reaches its links by keyboard', async () => {
    const user = userEvent.setup();
    setup({ link: { to: '/plan', text: 'Open Plan →' } });
    await user.tab();
    expect(screen.getByRole('link', { name: 'Open Plan →' })).toHaveFocus();
  });
});
