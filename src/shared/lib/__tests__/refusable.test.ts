import { describe, expect, it } from 'vitest';

import { refusable } from '../refusable';

describe('refusable', () => {
  it('throws the refusal out of a write and recognises it again', () => {
    const { refuse, refusedBy } = refusable<string>();
    let caught: unknown;
    try {
      refuse('in use');
    } catch (error) {
      caught = error;
    }
    expect(refusedBy(caught)?.refused).toBe('in use');
  });

  it('does not mistake another error or another feature refusal for its own', () => {
    const first = refusable<string>();
    const second = refusable<number>();
    expect(first.refusedBy(new Error('disk full'))).toBeNull();
    let caught: unknown;
    try {
      second.refuse(1);
    } catch (error) {
      caught = error;
    }
    expect(first.refusedBy(caught)).toBeNull();
  });
});
