/**
 * jsdom has no layout, so a virtualized list would render no rows. Elements marked
 * `data-virtual-scroll` report a 400 x 800 box; everything else stays 0.
 * Files that run without a DOM (the node environment) skip this.
 */
function sizeOfMarked(size: number) {
  return function (this: HTMLElement): number {
    return this.hasAttribute('data-virtual-scroll') ? size : 0;
  };
}

if (typeof HTMLElement !== 'undefined') {
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: sizeOfMarked(800),
  });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: sizeOfMarked(400),
  });
}
