import { act, render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { describe, expect, it } from 'vitest';

import { Toaster } from '../sonner';

describe('Toaster', () => {
  it('wraps a 120-character unbroken name in a toast title and description', async () => {
    const long = 'n'.repeat(120);
    render(<Toaster />);
    act(() => {
      toast(`Saved ${long}`, { description: `Couldn't save ${long}.` });
    });
    const title = await screen.findByText(`Saved ${long}`);
    expect(title).toHaveClass('min-w-0', 'wrap-anywhere');
    expect(screen.getByText(`Couldn't save ${long}.`)).toHaveClass('min-w-0', 'wrap-anywhere');
  });
});
