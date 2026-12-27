/** Router state that lets a dialog route open over the page you were on. */
export interface ModalState {
  readonly background: string;
  /** The history key of that page, so a list behind the dialog finds its session part (ADR 0018). */
  readonly backgroundKey?: string;
}

/** Where a page behind an editor dialog reads its own address: that page's query string and history key. */
export interface PageAddress {
  readonly search: string;
  readonly key: string | null;
}

export function modalState(location: {
  pathname: string;
  search: string;
  key?: string;
}): ModalState {
  const background = `${location.pathname}${location.search}`;
  return location.key === undefined ? { background } : { background, backgroundKey: location.key };
}

export function backgroundOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('background' in state)) return null;
  return typeof state.background === 'string' ? state.background : null;
}

export function backgroundKeyOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('backgroundKey' in state)) return null;
  return typeof state.backgroundKey === 'string' ? state.backgroundKey : null;
}
