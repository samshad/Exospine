import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { StorageFailurePage } from '../pages/StorageFailurePage';

describe('StorageFailurePage', () => {
  it('reloads when Reload is pressed', async () => {
    const onReload = vi.fn();
    render(<StorageFailurePage reason="x" onReload={onReload} />);

    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalledOnce();
  });
});
