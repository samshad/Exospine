import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useElementHeight } from '../use-element-width';

const original = globalThis.ResizeObserver;
afterEach(() => {
  globalThis.ResizeObserver = original;
});

describe('useElementHeight', () => {
  it('follows the border-box height, rounded up, as the element resizes', () => {
    let notify: () => void = () => undefined;
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        notify = () => {
          callback([], this);
        };
      }
      observe() {
        notify();
      }
      unobserve() {
        /* none */
      }
      disconnect() {
        /* none */
      }
    };
    const element = document.createElement('div');
    let height = 40.2;
    element.getBoundingClientRect = () => ({ height }) as DOMRect;
    const { result } = renderHook(() => useElementHeight(element));
    expect(result.current).toBe(41);
    height = 60;
    act(() => {
      notify();
    });
    expect(result.current).toBe(60);
  });

  it('is null with no element', () => {
    const { result } = renderHook(() => useElementHeight(null));
    expect(result.current).toBeNull();
  });
});
