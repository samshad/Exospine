/** Steps for the category search in the filters of the Tax report and the Custom report (#988). */
import type { Statement } from '@/db';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { categorySeed, entrySeed, testEntry } from '@/db/testing';
import {
  type CategoryId,
  type CivilDate,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type EntryId,
  type MinorUnits,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { FULL_LIST } from '@/domain/categories/ready-made/__tests__/people';
import { act, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, vi } from 'vitest';

import { OLD_PERSON } from './category-picker';
import { keptStart } from './kept-start';
import { renderApp } from './render-app';
import { endSummaryDay, startSummaryDay } from './summary-screen';

/** 2 January 2027 on a wide screen, and a clean page after each test. */
export function onReportDay() {
  beforeEach(() => {
    startSummaryDay('2027-01-02T15:00:00Z');
  });
  afterEach(() => {
    cleanup();
    endSummaryDay();
  });
}

/** The old 12 main Categories and a thirteenth, "Pets". */
export const THIRTEEN: readonly Statement[] = [
  ...OLD_PERSON,
  ...categorySeed(FULL_LIST.filter((category) => category.id === 'cat-pets')),
];

/** One recorded expense on the Cash Account, titled by its id. Amounts are in cents. */
export const spent = (
  title: string,
  category: string,
  cents: number,
  over: Parameters<typeof testEntry>[0] = {},
): Statement[] =>
  entrySeed([
    testEntry({
      id: title as EntryId,
      title,
      categoryId: category as CategoryId,
      amount: cents as MinorUnits,
      occurredOn: '2027-01-01' as CivilDate,
      ...over,
    }),
  ]);

/** The app on a report over one database; a reload keeps the history entry, as a browser does. */
export function openReport(path: string, seed: readonly Statement[]) {
  const kept = keptStart(seed);
  const show = (at: string, historyKey: string) =>
    renderApp({ path: at, historyKey, start: kept.start });
  let app = show(path, 'k1');
  const location = () => app.router.state.location;
  return {
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
    query: kept.query,
    router: () => app.router,
    address: () => decodeURIComponent(location().search),
    reload: () => {
      const { pathname, search, key } = location();
      cleanup();
      app = show(pathname + search, key);
    },
    /** To another page, and back with the Back button of the browser. */
    leaveAndBack: async () => {
      await act(() => app.router.navigate('/settings'));
      expect(location().pathname).toBe('/settings');
      await act(() => app.router.navigate(-1));
    },
  };
}
export type Report = ReturnType<typeof openReport>;

const boxesIn = (place: HTMLElement) =>
  within(place)
    .queryAllByRole('group', { name: /^(Expense|Income) categories$/ })
    .flatMap((group) => within(group).queryAllByRole<HTMLInputElement>('checkbox'));
const nameOf = (box: HTMLElement) => box.closest('label')?.textContent ?? '';

/** The Category check boxes of a panel, in their order. */
export const boxNames = (place: HTMLElement) => boxesIn(place).map(nameOf);
export const tickedNames = (place: HTMLElement) =>
  boxesIn(place)
    .filter((box) => box.checked)
    .map(nameOf);

export const box = (place: HTMLElement, name: string) =>
  within(place).getByRole('checkbox', { name });
export const field = (place: HTMLElement) =>
  within(place).getByRole('searchbox', { name: 'Search categories' });
export const noField = (place: HTMLElement) =>
  within(place).queryByRole('searchbox', { name: 'Search categories' });
export const status = (place: HTMLElement) => within(place).getByRole('status').textContent;

/** Replaces the text of the search field. */
export async function search(report: Report, place: HTMLElement, text: string) {
  await report.user.clear(field(place));
  await report.user.type(field(place), text);
}

/** A narrow screen, where the filters of the Custom report are a sheet. */
export function onPhone() {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

/** A Saved Report that picked these Categories. */
export const storedReport = (id: string, name: string, categories: readonly string[]) =>
  createSavedReportStatements(
    {
      id: id as SavedReportId,
      name,
      state: {
        version: CUSTOM_REPORT_STATE_VERSION,
        filter: { ...EMPTY_REPORT_FILTER, categoryIds: categories as CategoryId[] },
        view: DEFAULT_VIEW_SETTINGS,
      },
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  );
