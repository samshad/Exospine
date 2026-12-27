import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ItemNotFound } from '../ItemNotFound';

function show(text: string) {
  render(
    <MemoryRouter>
      <ItemNotFound text={text} backTo="/reports" backText="Back to Reports" />
    </MemoryRouter>,
  );
}

describe('ItemNotFound', () => {
  it('shows its text and a link with its own text to its own address', () => {
    show('This report no longer exists.');
    expect(screen.getByText('This report no longer exists.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to Reports' })).toHaveAttribute(
      'href',
      '/reports',
    );
  });

  it('wraps a 120-character unbroken text', () => {
    const long = 'x'.repeat(120);
    show(long);
    expect(screen.getByText(long)).toHaveClass('min-w-0', 'wrap-anywhere');
  });
});
