import {
  ALL_BOOKS_SCOPE,
  type BookId,
  type BookScope,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { type ReactNode, useState } from 'react';
import { type Location, type Navigator, NavigationType, Router } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useReportState } from '../hooks/use-report-state';

const memory = vi.hoisted(() => ({ isPending: false }));
vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDevicePreference: () => ({ data: undefined, isPending: memory.isPending }),
  useSetDevicePreference: () => ({ mutate: vi.fn() }),
}));

const HOME: BookScope = { kind: 'one', bookId: 'home' as BookId };
const SHOP: BookScope = { kind: 'one', bookId: 'shop' as BookId };
const SAVED: SavedReport = {
  id: 'r1' as SavedReportId,
  name: 'Q4 Clinic',
  state: {
    version: CUSTOM_REPORT_STATE_VERSION,
    filter: { ...EMPTY_REPORT_FILTER, books: ['business'] },
    view: DEFAULT_VIEW_SETTINGS,
  },
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
};

interface Props {
  scope: BookScope;
  saved?: SavedReport;
}

const at = (search: string, key: string): Location => ({
  pathname: '/reports/custom',
  search,
  hash: '',
  state: null,
  key,
});

/**
 * The hook under a router that holds every written address until `draw`, as the app's router does for
 * a moment: the address has changed, the page has not redrawn from it yet.
 */
function openHeld(initialProps: Props) {
  const written: string[] = [];
  let go: (location: Location) => void = () => undefined;
  const refuse = () => {
    throw new Error('The report only replaces its address');
  };
  const navigator: Navigator = {
    createHref: () => '',
    go: refuse,
    push: refuse,
    replace: (to) => {
      written.push(decodeURIComponent(typeof to === 'string' ? to : (to.search ?? '')));
    },
  };
  const HeldRouter = ({ children }: { children: ReactNode }) => {
    const [location, setLocation] = useState(() => at('', 'k1'));
    go = setLocation;
    return (
      <Router location={location} navigator={navigator} navigationType={NavigationType.Replace}>
        {children}
      </Router>
    );
  };
  const hook = renderHook(({ scope, saved }: Props) => useReportState(scope, 1, undefined, saved), {
    wrapper: HeldRouter,
    initialProps,
  });
  const visit = (search: string, key: string) => {
    act(() => {
      go(at(search, key));
    });
  };
  return {
    ...hook,
    written,
    visit,
    draw: (key: string) => {
      visit(written.at(-1) ?? '', key);
    },
    books: () => hook.result.current.filter.books,
  };
}

beforeEach(() => {
  memory.isPending = false;
});
afterEach(() => {
  sessionStorage.clear();
});

describe('useReportState start of a new report', () => {
  it('keeps the Book it wrote when the top bar Book changes before the address is drawn', () => {
    const { rerender, written, draw, books, result } = openHeld({ scope: HOME });
    expect(written.at(-1)).toContain('books=home');
    rerender({ scope: ALL_BOOKS_SCOPE });
    expect(books()).toEqual(['home']);
    expect(written.at(-1)).toContain('books=home');
    draw('k2');
    expect(books()).toEqual(['home']);
    expect(result.current.editable).toBe(true);
  });

  it('counts a top bar Book change made before the start is written', () => {
    memory.isPending = true;
    const { rerender, written, draw, books } = openHeld({ scope: HOME });
    expect(written).toEqual([]);
    rerender({ scope: SHOP });
    memory.isPending = false;
    rerender({ scope: SHOP });
    expect(written.at(-1)).toContain('books=shop');
    draw('k2');
    expect(books()).toEqual(['shop']);
  });

  it('starts the next new report from the top bar Book of that moment', () => {
    const { rerender, written, draw, visit, books } = openHeld({ scope: HOME });
    rerender({ scope: SHOP });
    draw('k2');
    visit('', 'k3');
    expect(written.at(-1)).toContain('books=shop');
    draw('k4');
    expect(books()).toEqual(['shop']);
  });

  it('holds nothing over a Saved Report and back to a new report', () => {
    const { rerender, written, books } = openHeld({ scope: HOME });
    rerender({ scope: SHOP, saved: SAVED });
    expect(written.at(-1)).toContain('books=business');
    expect(books()).toEqual(['business']);
    rerender({ scope: SHOP });
    expect(written.at(-1)).toContain('books=shop');
    expect(books()).toEqual(['shop']);
  });
});
