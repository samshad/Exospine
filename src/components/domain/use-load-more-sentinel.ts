import { useEffect, useRef } from 'react';

/**
 * Loads more when the end of a list scrolls into view: put the returned ref on a small marker
 * after the last row. `items` is the shown list, so a short page that leaves the marker in view
 * asks again.
 */
export function useLoadMoreSentinel(hasMore: boolean, items: unknown, onMore: () => void) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = end.current;
    if (!hasMore || node === null || typeof IntersectionObserver === 'undefined') return;
    const watcher = new IntersectionObserver((seen) => {
      if (seen.some((item) => item.isIntersecting)) onMore();
    });
    watcher.observe(node);
    return () => {
      watcher.disconnect();
    };
  }, [hasMore, items, onMore]);
  return end;
}
