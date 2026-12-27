import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SegmentedControl } from '../segmented-control';

const options = [
  { value: 'main', label: 'Main' },
  { value: 'sub', label: 'Sub' },
] as const;

describe('SegmentedControl', () => {
  it('marks the chosen option and reports a click', async () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Level" options={options} value="main" onChange={onChange} />);
    expect(screen.getByRole('radiogroup', { name: 'Level' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Main' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Sub' }));
    expect(onChange).toHaveBeenCalledWith('sub');
  });

  it('moves with the arrow keys', async () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Level" options={options} value="main" onChange={onChange} />);
    screen.getByRole('radio', { name: 'Main' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith('sub');
  });

  it('lets a part go to a next row and a long label wrap', () => {
    render(<SegmentedControl label="Level" options={options} value="main" onChange={vi.fn()} />);
    expect(screen.getByRole('radiogroup')).toHaveClass('flex-wrap', 'max-w-full');
    for (const part of screen.getAllByRole('radio')) {
      expect(part).toHaveClass('flex-auto', 'wrap-anywhere');
      expect(part).not.toHaveClass('rounded-full');
    }
  });

  it('keeps room for the bold label in every part, and names each part once', () => {
    render(<SegmentedControl label="Level" options={options} value="main" onChange={vi.fn()} />);
    for (const { label } of options) {
      const part = screen.getByRole('radio', { name: label });
      expect(part).toHaveAttribute('data-label', label);
      expect(part).toHaveClass(
        'after:invisible',
        'after:font-bold',
        'after:content-[attr(data-label)]',
        'after:[grid-area:1/1]',
        '*:[grid-area:1/1]',
      );
      expect(part).toHaveTextContent(new RegExp(`^${label}$`));
    }
  });

  it('points the group at its help line', () => {
    render(
      <SegmentedControl
        label="Level"
        options={options}
        value="main"
        onChange={vi.fn()}
        describedBy="help"
      />,
    );
    expect(screen.getByRole('radiogroup', { name: 'Level' })).toHaveAttribute(
      'aria-describedby',
      'help',
    );
  });

  it('does nothing when disabled', async () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Level"
        options={options}
        value="main"
        onChange={onChange}
        disabled
      />,
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Sub' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('takes no click and no key while a save is running, and is not disabled', async () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl label="Level" options={options} value="main" onChange={onChange} saving />,
    );
    const main = screen.getByRole('radio', { name: 'Main' });
    await userEvent.click(screen.getByRole('radio', { name: 'Sub' }));
    main.focus();
    await userEvent.keyboard('{ArrowRight}{Home}{End}');
    expect(onChange).not.toHaveBeenCalled();
    expect(main).toHaveFocus();
    expect(main).toBeEnabled();
    expect(main).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-disabled', 'true');
  });
});
