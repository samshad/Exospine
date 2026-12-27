import { describe, expect, it } from 'vitest';
import { backgroundOf, modalState } from '../modal-route';

describe('modal-route', () => {
  it('stores pathname plus search and reads it back', () => {
    const state = modalState({ pathname: '/entries', search: '?book=home' });
    expect(state).toEqual({ background: '/entries?book=home' });
    expect(backgroundOf(state)).toBe('/entries?book=home');
  });
  it('ignores anything that is not a modal state', () => {
    expect(backgroundOf(null)).toBeNull();
    expect(backgroundOf(undefined)).toBeNull();
    expect(backgroundOf('/x')).toBeNull();
    expect(backgroundOf({})).toBeNull();
    expect(backgroundOf({ background: 5 })).toBeNull();
  });
});
