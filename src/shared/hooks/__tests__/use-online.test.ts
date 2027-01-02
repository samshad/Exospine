/** Plan §5: `useOnline`, whether the browser says there is a connection. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useOnline } from '@/shared/hooks/use-online';

afterEach(() => {
  vi.restoreAllMocks();
});

const browserIs = (online: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);

/** What the browser does when the connection comes or goes. */
function browserSays(online: boolean) {
  browserIs(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

describe('useOnline', () => {
  it.each([true, false])('starts with what the browser says: %s', (online) => {
    browserIs(online);

    const { result } = renderHook(() => useOnline());

    expect(result.current).toBe(online);
  });

  it('follows the offline and online events', () => {
    browserIs(true);
    const { result } = renderHook(() => useOnline());

    browserSays(false);
    expect(result.current).toBe(false);

    browserSays(true);
    expect(result.current).toBe(true);
  });

  it('listens no more after the unmount', () => {
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const ofConnection = (calls: typeof added.mock.calls) =>
      calls.filter(([type]) => type === 'online' || type === 'offline');

    const { unmount } = renderHook(() => useOnline());
    const listening = ofConnection(added.mock.calls);
    expect(listening.map(([type]) => type).sort()).toEqual(['offline', 'online']);
    expect(ofConnection(removed.mock.calls)).toEqual([]);

    unmount();

    for (const [type, listener] of listening) {
      expect(removed).toHaveBeenCalledWith(type, listener);
    }
  });
});
