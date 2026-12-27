import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RetryingSaveError } from '../retrying-save';
import { showUndoToast } from '../undo-toast';
import { UNDO_WINDOW_MS } from '../undo-window';

const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast }));

interface ToastOptions {
  duration: number;
  action: { label: string; onClick: () => void };
  onDismiss: () => void;
  onAutoClose: () => void;
}
const shown = (): ToastOptions => toast.mock.calls[0]?.[1] as ToastOptions;

beforeEach(() => {
  vi.useFakeTimers();
  toast.mockClear();
  toast.error.mockClear();
  toast.dismiss.mockClear();
});
// Every Undo ends with its window, so none is left for the next test.
afterEach(() => {
  vi.advanceTimersByTime(UNDO_WINDOW_MS);
  vi.useRealTimers();
});

describe('showUndoToast', () => {
  it('shows the message with an Undo button for the undo window', () => {
    showUndoToast('Closed Cash', { undo: () => Promise.resolve(), failedMessage: 'Failed' });
    expect(toast.mock.calls[0]?.[0]).toBe('Closed Cash');
    expect(shown().duration).toBe(UNDO_WINDOW_MS);
    expect(shown().action.label).toBe('Undo');
  });

  it('runs undo once however often Undo is pressed', () => {
    const undo = vi.fn(() => Promise.resolve());
    showUndoToast('x', { undo, failedMessage: 'Failed' });
    shown().action.onClick();
    shown().action.onClick();
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('shows the failed message when undo rejects', async () => {
    showUndoToast('x', { undo: () => Promise.reject(new Error('no')), failedMessage: 'Failed' });
    shown().action.onClick();
    await vi.waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Failed');
    });
  });

  it('shows nothing when the Undo is still retrying', async () => {
    const undo = vi.fn(() =>
      Promise.reject(new RetryingSaveError(new Promise<boolean>(() => undefined))),
    );
    showUndoToast('x', { undo, failedMessage: 'Failed' });
    shown().action.onClick();
    await vi.waitFor(() => {
      expect(undo).toHaveBeenCalled();
    });
    await Promise.resolve();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

/** Presses Ctrl+Z; false when the press was taken. */
const press = (keys: KeyboardEventInit = {}, target: Element = document.body) =>
  fireEvent.keyDown(target, { key: 'z', ctrlKey: true, ...keys });

function offer(id = 'toast-id') {
  toast.mockReturnValueOnce(id);
  const undo = vi.fn(() => Promise.resolve());
  showUndoToast('x', { undo, failedMessage: 'Failed' });
  return undo;
}

describe('Ctrl+Z and Cmd+Z while an Undo is open', () => {
  it.each([
    ['Ctrl+Z', {}],
    ['Cmd+Z', { ctrlKey: false, metaKey: true }],
    ['Ctrl+Z with Caps Lock', { key: 'Z' }],
  ])('%s does what the button does, once, and closes the toast', (_name, keys) => {
    const undo = offer();
    expect(press(keys)).toBe(false);
    expect(press(keys)).toBe(true);
    shown().action.onClick();
    expect(undo).toHaveBeenCalledTimes(1);
    expect(toast.dismiss).toHaveBeenCalledExactlyOnceWith('toast-id');
  });

  it('does nothing after the button', () => {
    const undo = offer();
    shown().action.onClick();
    expect(press()).toBe(true);
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Ctrl+Shift+Z', { shiftKey: true }],
    ['Ctrl+Alt+Z', { altKey: true }],
    ['a held key', { repeat: true }],
    ['Z alone', { ctrlKey: false }],
    ['Ctrl+Y', { key: 'y' }],
  ])('leaves %s alone', (_name, keys) => {
    const undo = offer();
    expect(press(keys)).toBe(true);
    expect(undo).not.toHaveBeenCalled();
  });

  it('takes the newest first, then the one before it', () => {
    const first = offer('first');
    const second = offer('second');
    press();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(toast.dismiss).toHaveBeenLastCalledWith('second');
    press();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it.each(['input', 'textarea', 'select', 'div contenteditable'])(
    'leaves the undo of a person’s own %s alone',
    (kind) => {
      const undo = offer();
      const [tag = '', editable] = kind.split(' ');
      const field = document.body.appendChild(document.createElement(tag));
      if (editable !== undefined) field.setAttribute(editable, 'true');
      expect(press({}, field)).toBe(true);
      field.tabIndex = 0;
      field.focus();
      expect(press()).toBe(true);
      expect(undo).not.toHaveBeenCalled();
      field.remove();
    },
  );

  it('leaves a press that something else took', () => {
    const undo = offer();
    const take = (event: Event) => {
      event.preventDefault();
    };
    document.body.addEventListener('keydown', take);
    press();
    document.body.removeEventListener('keydown', take);
    expect(undo).not.toHaveBeenCalled();
  });

  it.each(['onDismiss', 'onAutoClose'] as const)('ends when the toast says %s', (end) => {
    const undo = offer();
    shown()[end]();
    expect(press()).toBe(true);
    expect(undo).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends after the undo window, and listens no more', () => {
    const removed = vi.spyOn(window, 'removeEventListener');
    const undo = offer();
    vi.advanceTimersByTime(UNDO_WINDOW_MS);
    expect(removed).toHaveBeenCalledWith('keydown', expect.any(Function));
    expect(press()).toBe(true);
    expect(undo).not.toHaveBeenCalled();
    removed.mockRestore();
  });
});
