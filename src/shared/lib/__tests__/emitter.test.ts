import { describe, expect, it, vi } from 'vitest';

import { createEmitter } from '../emitter';

describe('createEmitter', () => {
  it('tells every subscriber what was emitted', () => {
    const emitter = createEmitter<string>();
    const a = vi.fn();
    const b = vi.fn();
    emitter.subscribe(a);
    emitter.subscribe(b);

    emitter.emit('hello');

    expect(a).toHaveBeenCalledWith('hello');
    expect(b).toHaveBeenCalledWith('hello');
  });

  it('stops telling a subscriber once it unsubscribes', () => {
    const emitter = createEmitter<number>();
    const listener = vi.fn();
    const unsubscribe = emitter.subscribe(listener);

    unsubscribe();
    emitter.emit(1);

    expect(listener).not.toHaveBeenCalled();
  });

  it('works with no payload', () => {
    const emitter = createEmitter();
    const listener = vi.fn();
    emitter.subscribe(listener);
    emitter.emit();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
