import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { TooltipProvider } from '@/components/ui/tooltip';
import { NO_CATEGORY_HELP, type Category, type CategoryId } from '@/domain';

import { CategoryPicker } from '../CategoryPicker';

const CATEGORIES: Category[] = Array.from({ length: 10 }, (_, i) => ({
  id: `c${String(i)}` as CategoryId,
  name: `Cat ${String(i)}`,
  kind: 'expense',
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: i,
  isArchived: false,
}));

function Host({ onClear, label }: { onClear?: () => void; label?: string }) {
  const [value, setValue] = useState<CategoryId | null>(null);
  return (
    <TooltipProvider>
      <CategoryPicker
        categories={CATEGORIES}
        kind="expense"
        value={value}
        onChange={setValue}
        help={NO_CATEGORY_HELP}
        level="both"
        {...(label ? { label } : {})}
        {...(onClear
          ? {
              onClear: () => {
                onClear();
                setValue(null);
              },
            }
          : {})}
      />
    </TooltipProvider>
  );
}

const chip = () => screen.getByRole('button', { name: 'Cat 1' });
const pressed = () => {
  expect(chip()).toHaveAttribute('aria-pressed', 'true');
};

describe('CategoryPicker with onClear', () => {
  it('clears the choice when the chosen chip is pressed again', async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    render(<Host onClear={onClear} />);
    await user.click(chip());
    pressed();
    expect(onClear).not.toHaveBeenCalled();

    await user.click(chip());

    expect(onClear).toHaveBeenCalledOnce();
    expect(chip()).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps the choice without it', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(chip());
    await user.click(chip());
    pressed();
  });

  it('keeps the choice when it is chosen again under More', async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    render(<Host onClear={onClear} />);
    await user.click(chip());

    await user.click(screen.getByRole('button', { name: /^More/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cat 1' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onClear).not.toHaveBeenCalled();
    pressed();
  });

  it('is named "Category" unless it is given another label', () => {
    render(<Host />);
    expect(screen.getByRole('group', { name: 'Category' })).toBeVisible();
    render(<Host label="Count interest and fees under" />);
    expect(screen.getByRole('group', { name: 'Count interest and fees under' })).toBeVisible();
  });
});
