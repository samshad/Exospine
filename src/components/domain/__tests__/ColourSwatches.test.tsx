import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ColourSwatches } from '../ColourSwatches';

describe('ColourSwatches', () => {
  it('picks the starting grey when Custom is chosen with no colour yet', async () => {
    const onChange = vi.fn();
    render(<ColourSwatches value={null} onChange={onChange} disabled={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }));
    // the picker opens on grey; choosing exactly that grey fires no change event of its own
    expect(onChange).toHaveBeenCalledWith(0xff808080);
  });

  it('leaves an existing custom colour alone', async () => {
    const onChange = vi.fn();
    render(<ColourSwatches value={0xff123456} onChange={onChange} disabled={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
