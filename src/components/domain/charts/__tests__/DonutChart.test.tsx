import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { ChartSlice } from '../chart-types';
import { DonutChart } from '../DonutChart';

const SLICES: ChartSlice[] = [
  { key: 'food', label: 'Food', value: 60, colour: '#ff0000' },
  { key: 'refund', label: 'Refunds', value: -20, colour: '#00ff00' },
  { key: 'rent', label: 'Rent', value: 40, colour: '#0000ff' },
];

function setup(activeKey: string | null = null) {
  const onActive = vi.fn();
  render(
    <DonutChart
      slices={SLICES}
      centre={<span>Spent</span>}
      activeKey={activeKey}
      onActive={onActive}
      name="Category breakdown"
    />,
  );
  return onActive;
}

describe('DonutChart', () => {
  it('is a named group (not an image) that exposes one button per positive slice', () => {
    setup();
    const group = screen.getByRole('group', { name: 'Category breakdown' });
    expect(screen.queryByRole('img')).toBeNull();
    expect(within(group).getAllByRole('button')).toHaveLength(2);
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Food',
      'Rent',
    ]);
    expect(screen.getByText('Spent')).toBeInTheDocument();
  });

  it('has a roving tabindex that starts on the first slice and follows the active one', () => {
    setup('rent');
    expect(screen.getByRole('button', { name: 'Food' })).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('button', { name: 'Rent' })).toHaveAttribute('tabindex', '0');
  });

  it('starts the tab stop on the first slice with nothing active', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Food' })).toHaveAttribute('tabindex', '0');
  });

  it('calls onActive with the original index on focus, hover and tap', async () => {
    const onActive = setup();
    await userEvent.tab();
    expect(onActive).toHaveBeenLastCalledWith(0);
    await userEvent.hover(screen.getByRole('button', { name: 'Rent' }));
    expect(onActive).toHaveBeenLastCalledWith(2);
    await userEvent.click(screen.getByRole('button', { name: 'Food' }));
    expect(onActive).toHaveBeenLastCalledWith(0);
  });

  it('moves with the arrows past a hidden slice, wrapping around', async () => {
    const onActive = setup();
    await userEvent.tab();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Rent' })).toHaveFocus();
    expect(onActive).toHaveBeenLastCalledWith(2);
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Food' })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('button', { name: 'Rent' })).toHaveFocus();
  });

  it('selects with Enter and Space and clears with Escape', async () => {
    const onActive = setup();
    await userEvent.tab();
    onActive.mockClear();
    await userEvent.keyboard('{Enter}');
    expect(onActive).toHaveBeenLastCalledWith(0);
    await userEvent.keyboard(' ');
    expect(onActive).toHaveBeenLastCalledWith(0);
    await userEvent.keyboard('{Escape}');
    expect(onActive).toHaveBeenLastCalledWith(null);
  });

  it('draws a single slice as a whole ring', () => {
    render(
      <DonutChart
        slices={[{ key: 'a', label: 'All', value: 5, colour: '#123456' }]}
        activeKey={null}
        onActive={vi.fn()}
        name="One"
      />,
    );
    const path = screen.getByRole('button', { name: 'All' }).querySelector('path');
    expect(path?.getAttribute('d')).not.toContain('NaN');
    expect(path?.getAttribute('d')).not.toBe('');
  });

  it('draws nothing when no slice is positive', () => {
    render(
      <DonutChart
        slices={[{ key: 'a', label: 'Refund', value: -1, colour: '#123456' }]}
        activeKey={null}
        onActive={vi.fn()}
        name="None"
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});
