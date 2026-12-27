/**
 * jsdom has no ResizeObserver or scrollIntoView. Radix Switch, Select and Tooltip
 * (through Popper) call them, so every DOM test gets harmless no-op versions.
 * Files that run without a DOM (the node environment) skip this.
 */
class NoopResizeObserver {
  observe(): void {
    /* no layout in jsdom */
  }
  unobserve(): void {
    /* no layout in jsdom */
  }
  disconnect(): void {
    /* no layout in jsdom */
  }
}

if (typeof Element !== 'undefined') {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = NoopResizeObserver;
  }
  if (typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = function scrollIntoView(): void {
      /* no layout in jsdom */
    };
  }
}
