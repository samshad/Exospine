import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { OTHER_SLICE_COLOUR, type ChartSlice, type ShareChartProps } from '../chart-types';
import { sharedPointerTests } from './pointer-tests';

export const SHARE_SLICES: ChartSlice[] = [
  { key: 'food', label: 'Food', value: 60, colour: '#ff0000' },
  { key: 'refund', label: 'Refunds', value: -20, colour: '#00ff00' },
  { key: 'rent', label: 'Rent', value: 30, colour: '#0000ff' },
  { key: 'other', label: 'Other', value: 10, colour: OTHER_SLICE_COLOUR },
];

type ShareChart = (props: ShareChartProps) => React.JSX.Element;

/** The behaviour every share chart has, run once per chart. */
export function sharedShareTests(Chart: ShareChart) {
  function setup(activeKey: string | null = null) {
    const onActive = vi.fn();
    render(<Chart slices={SHARE_SLICES} activeKey={activeKey} onActive={onActive} name="Shares" />);
    return onActive;
  }

  sharedPointerTests(() => setup('food'), 'Shares', 'Rent');

  it('is a named group with one button per positive slice', () => {
    setup();
    expect(screen.getByRole('group', { name: 'Shares' })).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Food',
      'Rent',
      'Other',
    ]);
  });

  it('marks the active part with aria-pressed and gives it the tab stop', () => {
    setup('rent');
    expect(screen.getByRole('button', { name: 'Rent' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Food' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Rent' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('button', { name: 'Food' })).toHaveAttribute('tabindex', '-1');
  });

  it('calls onActive with the original index on hover and tap', async () => {
    const onActive = setup();
    await userEvent.hover(screen.getByRole('button', { name: 'Other' }));
    expect(onActive).toHaveBeenLastCalledWith(3);
    await userEvent.click(screen.getByRole('button', { name: 'Rent' }));
    expect(onActive).toHaveBeenLastCalledWith(2);
  });

  it('moves with the arrows past a hidden slice, selects with Enter and Space, clears with Escape', async () => {
    const onActive = setup();
    await userEvent.tab();
    expect(onActive).toHaveBeenLastCalledWith(0);
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Rent' })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('button', { name: 'Other' })).toHaveFocus();
    onActive.mockClear();
    await userEvent.keyboard('{Enter}');
    expect(onActive).toHaveBeenLastCalledWith(3);
    await userEvent.keyboard(' ');
    expect(onActive).toHaveBeenLastCalledWith(3);
    await userEvent.keyboard('{Escape}');
    expect(onActive).toHaveBeenLastCalledWith(null);
  });

  it('clears the highlight when the focus leaves the chart, not between its parts', async () => {
    const onActive = setup('rent');
    screen.getByRole('button', { name: 'Food' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Rent' })).toHaveFocus();
    expect(onActive).not.toHaveBeenCalledWith(null);
    await userEvent.tab();
    expect(document.body).toHaveFocus();
    expect(onActive).toHaveBeenLastCalledWith(null);
  });

  it('with select, hover and focus only highlight, a tap or key opens, Escape clears both', async () => {
    const onActive = vi.fn();
    const onSelect = vi.fn();
    render(
      <Chart
        slices={SHARE_SLICES}
        activeKey="rent"
        onActive={onActive}
        select={{ key: 'food', onSelect }}
        name="Shares"
      />,
    );
    expect(screen.getByRole('button', { name: 'Food' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Rent' })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.hover(screen.getByRole('button', { name: 'Other' }));
    expect(onActive).toHaveBeenLastCalledWith(3);
    screen.getByRole('button', { name: 'Rent' }).focus();
    expect(onActive).toHaveBeenLastCalledWith(2);
    expect(onSelect).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenLastCalledWith(2);
    await userEvent.keyboard(' ');
    expect(onSelect).toHaveBeenCalledTimes(2);
    onActive.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Other' }));
    expect(onSelect).toHaveBeenLastCalledWith(3);
    await userEvent.keyboard('{Escape}');
    expect(onSelect).toHaveBeenLastCalledWith(null);
    expect(onActive).toHaveBeenLastCalledWith(null);
  });

  it('draws the Other part in its own colour and nothing when no slice is positive', () => {
    const view = render(
      <Chart
        slices={[{ key: 'o', label: 'Other', value: 5, colour: OTHER_SLICE_COLOUR }]}
        activeKey={null}
        onActive={vi.fn()}
        name="One"
      />,
    );
    expect(view.container.querySelector(`[fill="${OTHER_SLICE_COLOUR}"]`)).not.toBeNull();
    view.rerender(
      <Chart
        slices={[{ key: 'r', label: 'Refund', value: -1, colour: '#123456' }]}
        activeKey={null}
        onActive={vi.fn()}
        name="None"
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
}
