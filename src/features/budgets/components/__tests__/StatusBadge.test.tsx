import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StatusBadge } from '../StatusBadge';

describe('StatusBadge', () => {
  it('is red when over, green when reached and plain grey when on track', () => {
    render(
      <>
        <StatusBadge status="over" />
        <StatusBadge status="reached" />
        <StatusBadge status="on-track" />
      </>,
    );
    expect(screen.getByText('Over')).toHaveAttribute('data-variant', 'destructive');
    expect(screen.getByText('Reached')).toHaveClass('bg-green-600', 'text-white');
    const onTrack = screen.getByText('On track');
    expect(onTrack).toHaveAttribute('data-variant', 'secondary');
    expect(onTrack).not.toHaveClass('bg-green-600');
  });

  it('never draws the Income status (Reached) as destructive, and keeps its text', () => {
    render(<StatusBadge status="reached" />);
    const badge = screen.getByText('Reached');
    expect(badge).not.toHaveAttribute('data-variant', 'destructive');
  });
});
