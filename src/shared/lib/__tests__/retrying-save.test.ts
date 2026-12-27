import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RefusedSaveError } from '../refused-save';
import { DeclinedWriteError, RetryingSaveError, toastIfNotKept } from '../retrying-save';

const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock('sonner', () => ({ toast }));

describe('toastIfNotKept', () => {
  beforeEach(() => {
    toast.error.mockClear();
  });

  it('shows the text for a refused or other error', () => {
    toastIfNotKept(new Error('Not saved: Exospine is now open in another tab.'), 'Could not x');
    toastIfNotKept('plain', 'Could not y');
    expect(toast.error).toHaveBeenCalledWith('Could not x');
    expect(toast.error).toHaveBeenCalledWith('Could not y');
  });

  it('adds the reason line when given', () => {
    toastIfNotKept(new Error('x'), 'Could not merge', 'It is archived.');
    expect(toast.error).toHaveBeenCalledWith('Could not merge', { description: 'It is archived.' });
  });

  it('gives the reason of a refused change, in place of any other line', () => {
    const refused = new RefusedSaveError('Its account no longer exists.');
    toastIfNotKept(refused, 'Could not move.');
    toastIfNotKept(refused, 'Could not merge.', 'Try again.');
    const reason = { description: 'Its account no longer exists.' };
    expect(toast.error.mock.calls).toEqual([
      ['Could not move.', reason],
      ['Could not merge.', reason],
    ]);
  });

  it('does not say the reason twice when the message already holds it', () => {
    const message = 'Could not restore: Its account no longer exists.';
    toastIfNotKept(new RefusedSaveError('Its account no longer exists.'), message);
    expect(toast.error.mock.calls).toEqual([[message]]);
  });

  it('stays quiet after "Go back"', () => {
    toastIfNotKept(new DeclinedWriteError(), 'Could not x');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('stays quiet for a retrying save', () => {
    toastIfNotKept(new RetryingSaveError(new Promise<boolean>(() => undefined)), 'Could not x');
    expect(toast.error).not.toHaveBeenCalled();
  });
});
