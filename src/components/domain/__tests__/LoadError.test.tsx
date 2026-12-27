import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { LoadError } from '../LoadError';

describe('LoadError', () => {
  it('shows the message as an alert and calls onRetry', async () => {
    const onRetry = vi.fn();
    render(<LoadError message="Could not load X." onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load X.');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
