import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ShareBars } from '../ShareBars';
import { stubWidth } from './charts-xy';
import { SHARE_SLICES, sharedShareTests } from './share-tests';

describe('ShareBars', () => {
  const original = globalThis.ResizeObserver;
  afterEach(() => {
    globalThis.ResizeObserver = original;
  });

  sharedShareTests(ShareBars);

  it('draws one row per part with its name, bar and percent, widest bar for the biggest part', () => {
    stubWidth(320);
    render(<ShareBars slices={SHARE_SLICES} activeKey={null} onActive={vi.fn()} name="Bars" />);
    expect(screen.getAllByRole('button')).toHaveLength(3);
    const food = screen.getByRole('button', { name: 'Food' });
    const rent = screen.getByRole('button', { name: 'Rent' });
    expect(within(food).getByText('Food')).toBeInTheDocument();
    expect(within(food).getByText('60%')).toBeInTheDocument();
    const width = (row: Element) => Number(row.querySelector('rect')?.getAttribute('width'));
    expect(width(food)).toBe(320);
    expect(width(rent)).toBe(160);
  });

  it('shows the percent a slice carries from the screen ranking, not its own share-out', () => {
    stubWidth(320);
    const slices = [
      { key: 'rent', label: 'Rent', value: 4850, colour: '#111111', percent: 49 },
      { key: 'food', label: 'Food', value: 4850, colour: '#222222', percent: 49 },
      { key: 'other', label: 'Other', value: 300, colour: '#333333', percent: 2 },
    ];
    render(<ShareBars slices={slices} activeKey={null} onActive={vi.fn()} name="Bars" />);
    const food = screen.getByRole('button', { name: 'Food' });
    expect(within(food).getByText('49%')).toBeInTheDocument();
    expect(
      within(screen.getByRole('button', { name: 'Other' })).getByText('2%'),
    ).toBeInTheDocument();
  });

  it('shows the amount text in place of the percent when a slice has one', () => {
    stubWidth(320);
    const slices = SHARE_SLICES.map((slice) => ({
      ...slice,
      amountText: `$${String(slice.value)}.00 CAD`,
    }));
    render(<ShareBars slices={slices} activeKey={null} onActive={vi.fn()} name="Bars" />);
    const food = screen.getByRole('button', { name: 'Food' });
    expect(within(food).getByText(`$${String(SHARE_SLICES[0]?.value)}.00 CAD`)).toBeInTheDocument();
    expect(within(food).queryByText('60%')).not.toBeInTheDocument();
  });

  it('keeps a long name clear of a long amount at 320 px', () => {
    stubWidth(320);
    const name = 'A very long Category name that cannot fit on one line';
    render(
      <ShareBars
        slices={[
          {
            key: 'long',
            label: name,
            value: 5,
            colour: '#111111',
            amountText: '$1,234,567.89 CAD',
          },
        ]}
        activeKey={null}
        onActive={vi.fn()}
        name="Bars"
      />,
    );
    const shown = within(screen.getByRole('button', { name })).getByText(/…$/);
    expect((shown.textContent.length + '$1,234,567.89 CAD'.length) * 6.5).toBeLessThanOrEqual(320);
  });

  it('keeps a long name readable at 320 px by cutting it with an ellipsis, never over the percent', () => {
    stubWidth(320);
    const name = 'A very long Category name that cannot fit on one line';
    render(
      <ShareBars
        slices={[{ key: 'long', label: name, value: 5, colour: '#111111' }]}
        activeKey={null}
        onActive={vi.fn()}
        name="Bars"
      />,
    );
    const shown = within(screen.getByRole('button', { name })).getByText(/…$/);
    expect(shown.textContent.length).toBeLessThan(name.length);
    expect(name.startsWith(shown.textContent.slice(0, -1))).toBe(true);
  });
});
