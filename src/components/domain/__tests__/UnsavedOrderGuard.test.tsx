import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UnsavedOrderGuard } from '../UnsavedOrderGuard';

const blockers = vi.hoisted(() => ({
  shouldBlock: null as null | (() => boolean),
  current: { state: 'unblocked', proceed: vi.fn(), reset: vi.fn() },
}));

vi.mock('react-router', () => ({
  useBlocker: (shouldBlock: () => boolean) => {
    blockers.shouldBlock = shouldBlock;
    return blockers.current;
  },
}));

describe('UnsavedOrderGuard', () => {
  beforeEach(() => {
    blockers.shouldBlock = null;
    blockers.current = { state: 'unblocked', proceed: vi.fn(), reset: vi.fn() };
  });

  it('stays closed while no leave is blocked', () => {
    render(
      <UnsavedOrderGuard shouldBlock={() => false} saving={false} message="Order not saved" />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it("shows the screen's message when a leave is blocked", () => {
    blockers.current = { state: 'blocked', proceed: vi.fn(), reset: vi.fn() };
    render(<UnsavedOrderGuard shouldBlock={() => true} saving={false} message="Order not saved" />);
    expect(screen.getByText('Order not saved')).toBeVisible();
  });

  it('Keep Editing resets the blocker', async () => {
    blockers.current = { state: 'blocked', proceed: vi.fn(), reset: vi.fn() };
    render(<UnsavedOrderGuard shouldBlock={() => true} saving={false} message="Order not saved" />);
    await userEvent.click(screen.getByRole('button', { name: 'Keep Editing' }));
    expect(blockers.current.reset).toHaveBeenCalledTimes(1);
  });

  it('Discard lets the leave go on', async () => {
    blockers.current = { state: 'blocked', proceed: vi.fn(), reset: vi.fn() };
    render(<UnsavedOrderGuard shouldBlock={() => true} saving={false} message="Order not saved" />);
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(blockers.current.proceed).toHaveBeenCalledTimes(1);
  });

  it('waits for a save in flight before discarding', () => {
    blockers.current = { state: 'blocked', proceed: vi.fn(), reset: vi.fn() };
    render(<UnsavedOrderGuard shouldBlock={() => true} saving={true} message="Order not saved" />);
    expect(screen.getByRole('button', { name: 'Discard' })).toBeDisabled();
  });
});
