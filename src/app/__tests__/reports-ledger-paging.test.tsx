import { entrySeed } from '@/db/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

/** One more than a page holds. */
const COUNT = 201;
const SEED = [
  ...ONBOARDED,
  ...entrySeed(Array.from({ length: COUNT }, (_, i) => dec(`e${String(i)}`, '2026-12-03'))),
];

let wide = true;
type Tell = (event: { matches: boolean }) => void;
let onWidth = new Set<Tell>();
/** The markers watched now, each with the call that says "in view". */
let watched = new Map<Element, () => void>();

class Watcher {
  private node: Element | null = null;
  private readonly seen: (items: { isIntersecting: boolean }[]) => void;
  constructor(seen: (items: { isIntersecting: boolean }[]) => void) {
    this.seen = seen;
  }
  observe(node: Element) {
    this.node = node;
    watched.set(node, () => {
      this.seen([{ isIntersecting: true }]);
    });
  }
  disconnect() {
    if (this.node !== null) watched.delete(this.node);
  }
}

function setWide(next: boolean) {
  wide = next;
  act(() => {
    onWidth.forEach((tell) => {
      tell({ matches: next });
    });
  });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  wide = true;
  onWidth = new Set();
  watched = new Map();
  vi.stubGlobal('IntersectionObserver', Watcher);
  window.matchMedia = ((query: string) => ({
    get matches() {
      return wide;
    },
    media: query,
    addEventListener: (_: string, tell: Tell) => onWidth.add(tell),
    removeEventListener: (_: string, tell: Tell) => onWidth.delete(tell),
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

/** The one marker watched; it is still on the page. */
async function marker() {
  await waitFor(() => {
    expect(watched.size).toBe(1);
  });
  const [node] = watched.keys();
  if (node === undefined) throw new Error('no marker');
  expect(node).toBeInTheDocument();
  return node;
}

const follows = (a: Node, b: Node) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const cardList = async () => {
  const list = (await screen.findByText('e0')).closest('ul');
  if (list === null) throw new Error('no cards');
  return list;
};

describe('Monthly Ledger, more rows than a page', () => {
  it('has the end marker of the wide ledger inside the scroll box of the table', async () => {
    renderApp({ path: '/reports', seed: SEED });
    const table = await screen.findByRole('table');
    const end = await marker();
    expect(table.parentElement).toHaveClass('overflow-auto');
    expect(table.parentElement?.contains(end)).toBe(true);
    expect(follows(table, end)).toBe(true);
    expect(within(table).getAllByRole('row')).toHaveLength(COUNT);
    act(() => watched.get(end)?.());
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(COUNT + 1);
    });
  });

  it('has the end marker after the list on cards', async () => {
    wide = false;
    renderApp({ path: '/reports', seed: SEED });
    const list = await cardList();
    const end = await marker();
    expect(list.contains(end)).toBe(false);
    expect(follows(list, end)).toBe(true);
  });

  it('watches the marker of the new layout when the width changes', async () => {
    renderApp({ path: '/reports', seed: SEED });
    const table = await screen.findByRole('table');
    await marker();
    setWide(false);
    const list = await cardList();
    expect(table).not.toBeInTheDocument();
    expect(follows(list, await marker())).toBe(true);
  });
});
