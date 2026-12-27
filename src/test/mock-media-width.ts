/** Whether a `(min-width: …px)` / `(max-width: …px)` query matches this width; any other query does not. */
function matches(query: string, width: number): boolean {
  const bounds = [...query.matchAll(/\((min|max)-width:\s*(\d+(?:\.\d+)?)px\)/g)];
  if (bounds.length === 0) return false;
  return bounds.every(([, kind, px]) =>
    kind === 'min' ? width >= Number(px) : width <= Number(px),
  );
}

/**
 * Sets the screen width every media query sees. `mockMediaWidth(360)` installs a
 * `window.matchMedia` that answers `min-width` and `max-width` queries (px) for that
 * width; any other query does not match. Pair it with `afterEach(clearMediaWidth)`.
 */
export function mockMediaWidth(px: number): void {
  window.matchMedia = ((query: string) => ({
    matches: matches(query, px),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

/** Removes the `window.matchMedia` that `mockMediaWidth` installed. */
export function clearMediaWidth(): void {
  delete (window as { matchMedia?: unknown }).matchMedia;
}
