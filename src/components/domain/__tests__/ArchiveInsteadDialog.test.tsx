import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import type { ArchiveInsteadDialogData } from '@/shared/lib/archive-instead';

import { ArchiveInsteadDialog } from '../ArchiveInsteadDialog';

function renderDialog(over: Partial<ArchiveInsteadDialogData> = {}) {
  const data: ArchiveInsteadDialogData = {
    open: true,
    title: 'Can\'t delete "Food"',
    message: 'Entries use it.',
    canArchiveInstead: true,
    onClose: vi.fn(),
    onArchiveInstead: vi.fn(),
    ...over,
  };
  render(
    <MemoryRouter>
      <ArchiveInsteadDialog dialog={data} busy={false} />
    </MemoryRouter>,
  );
}

describe('ArchiveInsteadDialog', () => {
  it('has no Merge into… unless the caller sets onMergeInto', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: 'Archive instead' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Merge into…' })).toBeNull();
  });

  it('shows Merge into… after Archive instead and calls it', async () => {
    const onMergeInto = vi.fn();
    renderDialog({ onMergeInto });
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names.indexOf('Merge into…')).toBeGreaterThan(names.indexOf('Archive instead'));
    await userEvent.click(screen.getByRole('button', { name: 'Merge into…' }));
    expect(onMergeInto).toHaveBeenCalledOnce();
  });
});
