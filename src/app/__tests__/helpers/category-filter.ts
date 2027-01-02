/** Steps for "Search categories" in the Filters panel of the Entries page and the ledger (#988). */
import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';

import { keptStart } from './kept-start';
import { renderApp } from './render-app';

/** One Entry of 1 December 2026, titled `title`. */
const entry = (title: string, category: string, cents: number, over = {}) =>
  testEntry({
    id: title as EntryId,
    title,
    categoryId: category as CategoryId,
    amount: cents as MinorUnits,
    occurredOn: '2026-12-01' as CivilDate,
    ...over,
  });

const inHealth = (sub: string) => ({ subcategoryId: sub as CategoryId });

/** Each amount is a power of two, so every set of Entries has a sum of its own. */
export const ENTRIES: readonly Statement[] = entrySeed([
  entry('Molar', 'cat-health', 100, inHealth('cat-health-dentist')),
  entry('Checkup', 'cat-health', 200, inHealth('cat-health-doctor')),
  entry('Clinic', 'cat-health', 400),
  entry('Kibble', 'cat-pets', 800),
  entry('Petrol', 'cat-car', 1600),
  entry('Milk', 'cat-groceries', 3200),
  entry('Present', 'cat-gifts-and-giving', 6400),
  entry('Cheque', 'cat-family-and-gifts', 12800, { direction: 'inflow' }),
]);

export const TITLES = [
  'Molar',
  'Checkup',
  'Clinic',
  'Kibble',
  'Petrol',
  'Milk',
  'Present',
  'Cheque',
] as const;

const row = (title: string) => screen.queryByRole('button', { name: new RegExp(title) });

/** The Entries list shows the Entries of these titles and no other. */
export async function listIs(shown: readonly (typeof TITLES)[number][]) {
  await waitFor(() => {
    expect(TITLES.filter((title) => row(title) !== null)).toEqual(
      TITLES.filter((title) => shown.includes(title)),
    );
  });
}

/** The app at `path`; `reload` is the browser's: same address, same history entry, same database. */
export function openAt(path: string, seed: readonly Statement[]) {
  const kept = keptStart(seed);
  let app = renderApp({ path, historyKey: 'k1', start: kept.start });
  const at = () => app.router.state.location;
  return {
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    path: () => at().pathname,
    params: (name: string) => new URLSearchParams(at().search).getAll(name),
    address: () => decodeURIComponent(at().search),
    go: (to: string) => act(() => app.router.navigate(to)),
    back: () => act(() => app.router.navigate(-1)),
    reload: () => {
      const { pathname, search, key } = at();
      cleanup();
      app = renderApp({ path: pathname + search, historyKey: key, start: kept.start });
    },
  };
}
export type FilterApp = ReturnType<typeof openAt>;

const named = (box: HTMLElement) => box.closest('label')?.textContent ?? '';

export const panelGone = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Filters' })).toBeNull();
  });

/** Presses the button that opens the Filters panel, and gives what a person finds there. */
export async function openPanel({ user }: FilterApp) {
  await user.click(
    await screen.findByRole('button', { name: /^(More filters|Filters)( \(\d+\))?$/ }),
  );
  const dialog = await screen.findByRole('dialog', { name: 'Filters' });
  const section = () => {
    const found = within(dialog).getByRole('heading', { name: 'Categories' }).parentElement;
    if (found === null) throw new Error('no Categories section');
    return within(found);
  };
  const field = () => section().getByRole('searchbox', { name: 'Search categories' });
  const box = (name: string) => section().getByRole('checkbox', { name });
  const namesIn = (group: string) => {
    const found = section().queryByRole('group', { name: group });
    return found === null ? [] : within(found).queryAllByRole('checkbox').map(named);
  };
  return {
    dialog,
    field,
    queryField: () => section().queryByRole('searchbox', { name: 'Search categories' }),
    status: () => section().getByRole('status').textContent,
    /** The Category check boxes of one Kind, in their order. */
    expense: () => namesIn('Expense categories'),
    income: () => namesIn('Income categories'),
    box,
    queryBox: (name: string) => section().queryByRole('checkbox', { name }),
    toggle: (name: string) => user.click(box(name)),
    flip: (name: 'No subcategory' | 'Not these categories') =>
      user.click(section().getByRole('switch', { name })),
    /** Every ticked check box and every switch that is on. */
    ticked: () => [
      ...section().queryAllByRole('checkbox', { checked: true }).map(named),
      ...section()
        .queryAllByRole('switch', { checked: true })
        .map((found) => document.querySelector(`label[for="${found.id}"]`)?.textContent),
    ],
    type: async (text: string) => {
      await user.clear(field());
      if (text !== '') await user.type(field(), text);
    },
    press: (name: 'Apply' | 'Reset') => user.click(within(dialog).getByRole('button', { name })),
    /** Applies the draft and waits for the panel to be gone. */
    apply: async () => {
      await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
      await panelGone();
    },
    close: async () => {
      await user.keyboard('{Escape}');
      await panelGone();
    },
  };
}
export type Panel = Awaited<ReturnType<typeof openPanel>>;
