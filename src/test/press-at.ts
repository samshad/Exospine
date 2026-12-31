import { fireEvent } from '@testing-library/react';

/** One whole press at a place. user-event clicks at (0, 0), which the second-press guard leaves alone. */
export function pressAt(element: Element, x: number, y: number, detail = 1): void {
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    pressPart(element, type, x, y, detail);
  }
}

/** One event of a press. Returns false when its default was prevented. */
export function pressPart(
  element: Element,
  type: string,
  x: number,
  y: number,
  detail = 1,
): boolean {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    detail,
  });
  // jsdom stamps events with the date, a browser with the page's clock.
  Object.defineProperty(event, 'timeStamp', { value: performance.now() });
  return fireEvent(element, event);
}

// Throwaway change.
