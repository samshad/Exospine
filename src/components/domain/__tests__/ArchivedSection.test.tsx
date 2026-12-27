import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ArchivedSection } from '../ArchivedSection';

describe('ArchivedSection', () => {
  it('renders nothing when the count is 0', () => {
    const { container } = render(<ArchivedSection count={0}>rows</ArchivedSection>);
    expect(container).toBeEmptyDOMElement();
  });

  it('starts collapsed and opens on click', async () => {
    render(<ArchivedSection count={2}>the rows</ArchivedSection>);
    const button = screen.getByRole('button', { name: 'Archived (2)' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('the rows')).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('the rows')).toBeInTheDocument();
  });

  it('shows a given title in place of the Archived (N) label', () => {
    render(
      <ArchivedSection count={3} title="Archived budgets">
        rows
      </ArchivedSection>,
    );
    expect(screen.getByRole('button', { name: 'Archived budgets' })).toBeInTheDocument();
    expect(screen.queryByText(/Archived \(/)).not.toBeInTheDocument();
  });
});
