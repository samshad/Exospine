import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SelectionBarState } from '@/domain';
import { SelectionBar } from '../selection/SelectionBar';

const original = globalThis.ResizeObserver;
afterEach(() => {
  globalThis.ResizeObserver = original;
});

/** The width every observed element reports: the bar (role toolbar) gets `bar`, the count and
 * the hidden one-row copy (count, hints and buttons) 200, so everything fits inline from 200 px. */
let barWidth = 0;
const observers: {
  element: Element;
  callback: ResizeObserverCallback;
  observer: ResizeObserver;
}[] = [];

function report(entry: (typeof observers)[number]) {
  const width = entry.element.getAttribute('role') === 'toolbar' ? barWidth : 200;
  entry.callback([{ contentRect: { width } } as ResizeObserverEntry], entry.observer);
}

function stubWidth(width: number) {
  barWidth = width;
  observers.length = 0;
  globalThis.ResizeObserver = class {
    private readonly callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }
    observe(element: Element) {
      const entry = { element, callback: this.callback, observer: this };
      observers.push(entry);
      report(entry);
    }
    unobserve() {
      /* none */
    }
    disconnect() {
      /* none */
    }
  };
}

/** The bar's slot changes width: every observer hears about it, as in a browser. */
function resizeBar(width: number) {
  barWidth = width;
  act(() => {
    observers.forEach(report);
  });
}

const state: SelectionBarState = { count: 2, readOnlyArchive: false, canCopy: false, editId: null };

function setup(extra: { account?: string | null; removeBudget?: () => void } = {}) {
  const calls = { category: vi.fn(), delete: vi.fn(), clear: vi.fn() };
  render(
    <SelectionBar
      state={state}
      showBook
      actions={{
        category: calls.category,
        account: vi.fn(),
        book: vi.fn(),
        delete: calls.delete,
        ...(extra.removeBudget ? { removeBudget: extra.removeBudget } : {}),
        hints: { account: extra.account ?? null },
      }}
      onSelectAll={vi.fn()}
      onEdit={vi.fn()}
      onClear={calls.clear}
    />,
  );
  return calls;
}

describe('SelectionBar on a narrow slot (D27)', () => {
  it('moves Remove from this budget into More when narrow (story 94)', async () => {
    stubWidth(150);
    const removeBudget = vi.fn();
    setup({ removeBudget });
    expect(screen.queryByRole('button', { name: 'Remove from this budget' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from this budget' }));
    expect(removeBudget).toHaveBeenCalledTimes(1);
  });

  it('keeps every action on the bar when it is wide', () => {
    stubWidth(900);
    setup();
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Category' })).toBeTruthy();
  });

  it('wide: the hints stay as lines under the count, tied to their buttons', () => {
    stubWidth(900);
    setup({ account: 'No other open CAD account to move to.' });
    const hint = screen.getByText('No other open CAD account to move to.');
    expect(screen.getByRole('button', { name: 'Account' }).getAttribute('aria-describedby')).toBe(
      hint.id,
    );
    expect(screen.getByText('Select 1 entry to edit')).toBeTruthy();
  });

  it('switches at the width where the count with hints and one row of buttons stop fitting, and back', () => {
    stubWidth(200);
    setup();
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
    resizeBar(199);
    expect(screen.getByRole('button', { name: 'More' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Category' })).toBeNull();
    resizeBar(200);
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Category' })).toBeTruthy();
  });

  it('moves Edit, Category, Account and Book into More; Delete, Clear, Select all stay', async () => {
    stubWidth(150);
    const calls = setup();
    for (const name of ['Delete', 'Clear', 'Select all', 'More']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    for (const name of ['Edit', 'Category', 'Account', 'Book']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Category' }));
    expect(calls.category).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(calls.delete).toHaveBeenCalledTimes(1);
  });

  it('shows no hint lines under the count; the menu shows each hint under its disabled item (D28)', async () => {
    stubWidth(150);
    setup({ account: 'No other open CAD account to move to.' });
    expect(screen.queryByText('No other open CAD account to move to.')).toBeNull();
    expect(screen.queryByText('Select 1 entry to edit')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    const item = await screen.findByRole('menuitem', { name: 'Account' });
    expect(item.getAttribute('aria-disabled')).toBe('true');
    const hint = screen.getByText('No other open CAD account to move to.');
    expect(item.getAttribute('aria-describedby')).toBe(hint.id);
    const edit = screen.getByRole('menuitem', { name: 'Edit' });
    expect(edit.getAttribute('aria-disabled')).toBe('true');
    expect(edit.getAttribute('aria-describedby')).toBe(
      screen.getByText('Select 1 entry to edit').id,
    );
  });

  it('goal tools: only the count, Select all, Remove from this goal and Clear; Remove goes into More when narrow', async () => {
    stubWidth(900);
    const removeGoal = vi.fn();
    const goalActions = { category: vi.fn(), delete: vi.fn(), removeGoal };
    const view = render(
      <SelectionBar
        state={state}
        tools="goal"
        actions={goalActions}
        onSelectAll={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(screen.getByText('2 selected')).toBeTruthy();
    expect(screen.queryByText('Select 1 entry to edit')).toBeNull();
    const names = screen.getAllByRole('button').map((button) => button.textContent);
    expect(names).toEqual(['Select all', 'Remove from this goal', 'Clear']);
    view.unmount();
    stubWidth(150);
    render(
      <SelectionBar
        state={state}
        tools="goal"
        actions={goalActions}
        onSelectAll={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Remove from this goal' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'More' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Remove from this goal' }));
    expect(removeGoal).toHaveBeenCalledTimes(1);
    expect(goalActions.category).not.toHaveBeenCalled();
  });

  it('goal tools: Remove from this goal is disabled without its action', () => {
    stubWidth(900);
    render(<SelectionBar state={state} tools="goal" onSelectAll={vi.fn()} onClear={vi.fn()} />);
    expect(
      screen.getByRole('button', { name: 'Remove from this goal' }).hasAttribute('disabled'),
    ).toBe(true);
  });
});
