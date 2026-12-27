import type { Statement } from '@/db';
import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import type { CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { CATEGORY_SEED } from './helpers/category-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  window.sessionStorage.clear();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const entry = (id: string, category: string, cents: number) =>
  testEntry({
    id: id as EntryId,
    title: id,
    occurredOn: '2026-12-04' as CivilDate,
    categoryId: category as CategoryId,
    amount: cents as MinorUnits,
  });
const subs = (main: CategoryId) =>
  Array.from({ length: 7 }, (_, at) =>
    testCategory({
      id: `${main}-s${String(at)}` as CategoryId,
      name: `Part ${String(at)}`,
      parentId: main,
    }),
  );
/** Groceries $996 and Dining Out $4 in one month: Dining Out is under 1% of spending. */
const TINY_SEED = [
  ...ONBOARDED,
  ...entrySeed([entry('big', 'cat-groceries', 99600), entry('small', 'cat-dining-out', 400)]),
];
/** Groceries and Dining Out each hold seven Subcategories with money, so each shows "3 more". */
const MORE_SEED = [
  ...CATEGORY_SEED,
  ...categorySeed([
    ...subs('cat-groceries' as CategoryId),
    ...subs('cat-dining-out' as CategoryId),
  ]),
  ...entrySeed(
    ['cat-groceries', 'cat-dining-out'].flatMap((main) =>
      Array.from({ length: 7 }, (_, at) =>
        entry(`${main}-e${String(at)}`, `${main}-s${String(at)}`, 1000),
      ),
    ),
  ),
];

async function open(seed: readonly Statement[] = CATEGORY_SEED) {
  const rendered = renderApp({
    path: '/reports/category',
    from: '/overview',
    historyKey: 'k1',
    seed,
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await screen.findByText('Spent in December');
  return { ...rendered, user };
}

const fail = (): never => {
  throw new Error('missing element');
};
const parts = () => within(screen.getByRole('group', { name: 'Where the money goes' }));
const groceriesPart = () => parts().getAllByRole('button').at(0) ?? fail();
const transportPart = () => parts().getByRole('button', { name: /^Transport/ });
const card = () => screen.queryByRole('heading', { name: 'Groceries', level: 3 });
/** The share card's readout names the highlighted part (else the biggest, Groceries). */
const readout = (name: string) =>
  within(screen.getByRole('region', { name: 'Where the money goes' })).queryByText(
    new RegExp(`^${name} · `),
  );

describe('Category detail card', () => {
  it('stays closed while a chart part is only hovered or focused', async () => {
    const { user } = await open();
    expect(card()).toBeNull();
    await user.hover(transportPart());
    expect(readout('Transport')).toBeInTheDocument();
    expect(transportPart()).toHaveAttribute('aria-pressed', 'false');
    act(() => {
      groceriesPart().focus();
    });
    expect(readout('Groceries')).toBeInTheDocument();
    expect(groceriesPart()).toHaveAttribute('aria-pressed', 'false');
    expect(card()).toBeNull();
  });

  it('marks only the open part pressed, not the highlighted one', async () => {
    const { user } = await open();
    await user.click(groceriesPart());
    expect(groceriesPart()).toHaveAttribute('aria-pressed', 'true');
    await user.hover(transportPart());
    expect(readout('Transport')).toBeInTheDocument();
    expect(parts().getAllByRole('button', { pressed: true })).toEqual([groceriesPart()]);
  });

  it('opens on a click, on Enter and on Space', async () => {
    const { user } = await open();
    await user.click(groceriesPart());
    expect(card()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(card()).toBeNull();
    act(() => {
      groceriesPart().focus();
    });
    await user.keyboard('{Enter}');
    expect(card()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(card()).toBeNull();
    act(() => {
      groceriesPart().focus();
    });
    await user.keyboard(' ');
    expect(card()).toBeInTheDocument();
  });

  it('Escape clears the highlight and the open Category', async () => {
    const { user } = await open();
    await user.click(groceriesPart());
    expect(card()).toBeInTheDocument();
    await user.hover(transportPart());
    expect(readout('Transport')).toBeInTheDocument();
    fireEvent.keyDown(transportPart(), { key: 'Escape' });
    expect(card()).toBeNull();
    expect(readout('Transport')).toBeNull();
    expect(readout('Groceries')).toBeInTheDocument();
    expect(parts().queryAllByRole('button', { pressed: true })).toEqual([]);
  });

  it('opens from a Benchmarks row and shows the summary, history and what is inside', async () => {
    const { user } = await open();
    const list = within(
      screen.getByRole('region', { name: 'Category Benchmarks · Current vs Rolling Average' }),
    );
    await user.click(list.getByRole('button', { name: 'Groceries' }));
    expect(card()).toBeInTheDocument();
    expect(screen.getByText(/\$354\.00 CAD in Dec · \d+% of spending/)).toBeInTheDocument();
    expect(screen.getByText('Monthly History')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Line' })).toBeInTheDocument();
    expect(screen.getByText('Inside Groceries')).toBeInTheDocument();
    expect(screen.getByText('Inside Groceries')).toHaveClass('wrap-anywhere');
    expect(screen.getByRole('link', { name: 'View Entries' })).toBeInTheDocument();
    const order = [
      screen.getByRole('heading', { name: 'Category Benchmarks · Current vs Rolling Average' }),
      screen.getByRole('heading', { name: 'Groceries', level: 3 }),
    ];
    expect(order[0]?.compareDocumentPosition(order[1] ?? fail())).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('keeps the open Category and history view after visiting the Entries and coming back', async () => {
    const { user, router } = await open();
    await user.click(groceriesPart());
    await user.click(screen.getByRole('radio', { name: 'Line' }));
    await user.click(screen.getByRole('link', { name: 'View Entries' }));
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    expect(router.state.location.search).toContain('2026-12');
    await act(async () => {
      await router.navigate(-1);
    });
    expect(await screen.findByRole('heading', { name: 'Groceries', level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Line' })).toBeChecked();
  });

  it('sets the top-bar Book and opens the Entries from a Benchmarks "Open"', async () => {
    const { user, router } = await open();
    await user.click(screen.getByRole('link', { name: 'Inspect Groceries entries' }));
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    expect(useBookScopeStore.getState().scope).toEqual({ kind: 'all' });
  });

  it('has Download CSV in the header', async () => {
    await open();
    const header = screen.getByRole('heading', { name: 'Category Report' }).closest('header');
    expect(
      within(header ?? fail()).getByRole('button', { name: 'Download CSV' }),
    ).toBeInTheDocument();
  });

  it('lets a long name and the header wrap instead of scrolling sideways', async () => {
    const { user } = await open();
    await user.click(groceriesPart());
    const heading = screen.getByRole('heading', { name: 'Groceries', level: 3 });
    expect(heading).toHaveClass('break-words');
    expect(heading.parentElement).toHaveClass('min-w-0');
    expect(heading.parentElement?.parentElement).toHaveClass('flex-wrap');
    const inside = screen.getByText('Inside Groceries').parentElement;
    const partName = within(inside ?? fail()).getAllByRole('listitem')[0]?.firstElementChild;
    expect(partName).toHaveClass('min-w-0', 'break-words');
  });

  it('shows a share that rounds to 0 as "<1%", never "0%"', async () => {
    const { user } = await open(TINY_SEED);
    const other = parts().getByRole('button', { name: /^Other, / });
    expect(other).toHaveAccessibleName(/, <1%$/);
    const list = within(
      screen.getByRole('region', { name: 'Category Benchmarks · Current vs Rolling Average' }),
    );
    await user.click(list.getByRole('button', { name: 'Dining Out' }));
    expect(screen.getByText(/in Dec · <1% of spending/)).toBeInTheDocument();
    expect(screen.queryByText(/ 0% of spending/)).toBeNull();
  });

  it('closes "<N> more" again when another Category opens', async () => {
    const { user } = await open(MORE_SEED);
    await user.click(groceriesPart());
    await user.click(screen.getByRole('button', { name: '3 more' }));
    expect(screen.queryByRole('button', { name: '3 more' })).toBeNull();
    await user.click(parts().getByRole('button', { name: /^Dining Out/ }));
    expect(screen.getByRole('heading', { name: 'Dining Out', level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3 more' })).toBeInTheDocument();
  });
});
