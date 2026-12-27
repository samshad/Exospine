import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { CashFlowCard } from '../components/CashFlowCard';
import type { CashFlowView } from '../model/cash-flow-view';

const daily = { charts: [], activeOf: () => null, setActive: () => undefined };

function Harness() {
  const [view, setView] = useState<CashFlowView>('income-spending');
  return (
    <CashFlowCard data={{ title: 'December cash flow', rows: [], view, onView: setView, daily }} />
  );
}

const choice = (name: string) => screen.getByRole('button', { name });

describe('Cash flow view toggle', () => {
  it('is a labelled group of two buttons, the shown view pressed and the only tab stop', () => {
    render(<Harness />);
    expect(screen.getByRole('group', { name: 'Cash flow view' })).toBeInTheDocument();
    expect(choice('Income vs spending')).toHaveAttribute('aria-pressed', 'true');
    expect(choice('Income vs spending')).toHaveAttribute('tabindex', '0');
    expect(choice('Daily')).toHaveAttribute('aria-pressed', 'false');
    expect(choice('Daily')).toHaveAttribute('tabindex', '-1');
  });

  it('moves focus and selects with Right, Left, Down and Up', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    choice('Income vs spending').focus();
    await user.keyboard('{ArrowRight}');
    expect(choice('Daily')).toHaveFocus();
    expect(choice('Daily')).toHaveAttribute('aria-pressed', 'true');
    expect(choice('Daily')).toHaveAttribute('tabindex', '0');
    await user.keyboard('{ArrowLeft}');
    expect(choice('Income vs spending')).toHaveFocus();
    expect(choice('Income vs spending')).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{ArrowDown}');
    expect(choice('Daily')).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(choice('Income vs spending')).toHaveFocus();
    expect(choice('Income vs spending')).toHaveAttribute('aria-pressed', 'true');
  });

  it('selects on a click', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(choice('Daily'));
    expect(choice('Daily')).toHaveAttribute('aria-pressed', 'true');
  });
});
