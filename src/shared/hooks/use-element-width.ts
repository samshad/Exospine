import { useEffect, useState } from 'react';

/**
 * The element's content-box width in CSS pixels, kept current by a ResizeObserver. Null until
 * the first measure, and where the browser has no ResizeObserver.
 */
export function useElementWidth(element: Element | null): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    if (element === null || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next !== undefined) setWidth(next);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  return width;
}

/**
 * The element's border-box height in CSS pixels, rounded up, kept current by a ResizeObserver.
 * Null until the first measure, and where the browser has no ResizeObserver.
 */
export function useElementHeight(element: HTMLElement | null): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    if (element === null || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      setHeight(Math.ceil(element.getBoundingClientRect().height));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  return height;
}
