/**
 * People and steps for every form with a Category choice (#987). Today is 2 January 2027, so "the last
 * 12 months" run from 3 January 2026 to 2 January 2027 (R13).
 */
import type { Statement } from '@/db';
import { bookSeed, categorySeed, entrySeed, testBook, testEntry } from '@/db/testing';
import type { BookId, CategoryId, CivilDate, EntryId } from '@/domain';
import { FULL_LIST } from '@/domain/categories/ready-made/__tests__/people';
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, vi } from 'vitest';

import { keptStart } from './kept-start';
import { ONBOARDED, renderApp } from './render-app';

export const TODAY = '2027-01-02';

/** Sets the clock to `TODAY` before each test of a file, and back after it. */
export function onToday() {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
    window.sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

/** A person with the old 12 Categories and no Subcategory. */
export const OLD_PERSON: readonly Statement[] = ONBOARDED;

/** A person with all 30 ready-made Categories and their 242 Subcategories. */
export const FULL_PERSON: readonly Statement[] = [
  ...ONBOARDED,
  { sql: 'DELETE FROM categories', params: [] },
  ...categorySeed(FULL_LIST),
];

export const STUDIO = 'studio' as BookId;
/** An active business Book named "Studio". */
export const WITH_STUDIO: readonly Statement[] = bookSeed([testBook({ id: STUDIO })]);

/** `times` recorded Entries of a Category on one day; the ids come from the Category and the day. */
export const used = (category: string, times: number, on = '2026-12-01'): Statement[] =>
  entrySeed(
    Array.from({ length: times }, (_, i) =>
      testEntry({
        id: `${category}-${on}-${String(i)}` as EntryId,
        title: `Used ${category} ${String(i)}`,
        categoryId: category as CategoryId,
        occurredOn: on as CivilDate,
      }),
    ),
  );

/** The whole app at `path` over one database; `reload` starts it again over the same one. */
export function openApp(path: string, seed: readonly Statement[], from?: string) {
  const kept = keptStart(seed);
  const show = (at: string, before?: string) =>
    renderApp({ path: at, start: kept.start, ...(before === undefined ? {} : { from: before }) });
  let app = show(path, from);
  return {
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    query: kept.query,
    /** One step back, as the Back button of the browser. */
    back: () => act(() => app.router.navigate(-1)),
    go: (to: string) => act(() => app.router.navigate(to)),
    path: () => app.router.state.location.pathname,
    /** A fresh start of the page that is open, or of another one. */
    reload: (at = app.router.state.location.pathname + app.router.state.location.search) => {
      cleanup();
      app = show(at);
    },
  };
}
export type App = ReturnType<typeof openApp>;

const namesIn = (group: HTMLElement, pressed?: boolean) =>
  within(group)
    .queryAllByRole('button', pressed === undefined ? {} : { pressed })
    .map((button) => button.getAttribute('aria-label') ?? button.textContent);

/**
 * What a person finds in one Category choice. `place` is the form or dialog around it, `label` the
 * name of the choice. Names are as they are read out, such as "Dentist, in Health" for a match (R5).
 */
export function choice(place: HTMLElement, label = 'Category') {
  const group = () => within(place).getByRole('group', { name: label });
  const subs = () => within(place).getByRole('group', { name: 'Subcategory' });
  return {
    field: () => within(group()).getByRole('searchbox', { name: 'Search categories' }),
    /** What is said aloud under the field (R8). */
    status: () => within(group()).getByRole('status').textContent,
    /** The first choices, or the matches while something is typed, in their order, without "More". */
    shown: () => namesIn(group()).filter((name) => name !== 'More'),
    chosen: () => namesIn(group(), true),
    button: (name: string) => within(group()).getByRole('button', { name }),
    /** The Subcategory chips in their order, with "No subcategory" and "Show all ...". */
    subcategories: () => namesIn(subs()),
    chosenSubcategory: () => namesIn(subs(), true),
    subcategory: (name: string) => within(subs()).getByRole('button', { name }),
  };
}

/** The Entry form once its fields are there. */
export async function entryForm(name: 'New entry' | 'Edit entry' = 'New entry') {
  const form = await screen.findByRole('dialog', { name });
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  return form;
}

/** On the Entries page: ticks these rows, presses "Category" and waits for the bulk dialog. */
export async function openBulkCategory(user: App['user'], ...titles: readonly string[]) {
  for (const title of titles) {
    await user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
  }
  await user.click(screen.getByRole('button', { name: 'Category' }));
  const dialog = await screen.findByRole('dialog', { name: /^Change category/ });
  await within(dialog).findByRole('searchbox', { name: 'Search categories' });
  return dialog;
}

export const openMore = async (user: App['user'], place: HTMLElement) => {
  await user.click(within(place).getByRole('button', { name: 'More' }));
  return screen.findByRole('dialog', { name: 'Category' });
};
