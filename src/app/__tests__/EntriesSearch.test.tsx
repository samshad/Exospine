// @vitest-environment jsdom
/** The search on the Entries page: the field, its chip, Reset, history and the toolbar (03 §2.3.1, ADR 0018). */
import { listFilteredPage } from '@/db/repositories/filtered-entries';
import type * as FilteredEntries from '@/db/repositories/filtered-entries';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import type { BookId } from '@/domain';
import {
  advance,
  ALL,
  field,
  LUNCHES,
  openList,
  pause,
  row,
  rows,
  setUpSearchClock,
  withinPause,
} from './helpers/entries-search';

vi.mock('@/db/repositories/filtered-entries', async (importOriginal) => {
  const actual = await importOriginal<typeof FilteredEntries>();
  return { ...actual, listFilteredPage: vi.fn(actual.listFilteredPage) };
});

setUpSearchClock();

const clearButton = () => screen.queryByRole('button', { name: 'Clear search' });

describe('Typing in the Entries search', () => {
  it('keeps every letter, waits for a pause, and ends on the last text', async () => {
    const { search, user } = await openList();
    await withinPause(async () => {
      await search('lunch');
      await advance(200);
      await user.type(field(), ' box');
      expect(field()).toHaveValue('lunch box');
      await advance(200);
      expect(ALL.filter((title) => row(title) !== null)).toEqual(ALL);
    });
    await rows(['Lunch box']);
  });

  it('never lets a slow older search overwrite a newer one', async () => {
    const list = vi.mocked(listFilteredPage);
    const real = list.getMockImplementation();
    if (real === undefined) throw new Error('no read');
    onTestFinished(() => {
      list.mockImplementation(real);
    });
    const { search } = await openList();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    list.mockImplementation(async (...args) => {
      const page = await real(...args);
      if (args[1].search === 'lunch') {
        held += 1;
        await gate;
      }
      return page;
    });
    await search('lunch');
    await waitFor(() => {
      expect(held).toBeGreaterThan(0);
    });
    await search('salary');
    await rows(['Salary pay']);
    await act(async () => {
      release();
      await gate;
    });
    await pause();
    await rows(['Salary pay']);
    expect(field()).toHaveValue('salary');
  });

  it('shows the whole list, with no late narrowing, when cleared during the wait', async () => {
    const { search, user, press } = await openList();
    await search('salary');
    await user.clear(field());
    await pause();
    await rows(ALL);
    await search('salary');
    await press('Clear search');
    expect(field()).toHaveValue('');
    await pause();
    await rows(ALL);
  });

  it('takes a paste, a paste over it, and a paste with a line break and spaces', async () => {
    const { user } = await openList();
    await user.click(field());
    await user.paste('salary');
    expect(field()).toHaveValue('salary');
    await rows(['Salary pay']);
    await user.tripleClick(field());
    await user.paste('lunch');
    expect(field()).toHaveValue('lunch');
    await rows(LUNCHES);
    await user.tripleClick(field());
    await user.paste('  box \n  lunch  ');
    await rows(['Lunch box']);
  });
});

describe('"Select all" right after typing', () => {
  it.each([
    ['fewer', 'lunch', LUNCHES, 'lunch box', ['Lunch box']],
    ['more', 'lunch box', ['Lunch box'], 'lunch', LUNCHES],
  ])('selects the finds of the new words: %s', async (_name, before, first, after, finds) => {
    const { search, user } = await openList();
    await search(before);
    await rows(first);
    await pause();
    await withinPause(async () => {
      await user.tripleClick(field());
      await user.paste(after);
      await user.click(screen.getByRole('checkbox', { name: 'Select Lunch box' }));
      await user.click(screen.getByRole('button', { name: 'Select all' }));
    });
    await rows(finds);
    await pause();
    expect(screen.getByText(/^\d+ selected/)).toHaveTextContent(`${String(finds.length)} selected`);
    for (const title of finds) {
      expect(screen.getByRole('checkbox', { name: `Select ${title}` })).toBeChecked();
    }
  });
});

describe('Clearing the Entries search', () => {
  it('offers "Clear search" only with words, then empties and shows everything', async () => {
    const { search, press } = await openList();
    expect(clearButton()).toBeNull();
    await search('salary');
    await rows(['Salary pay']);
    await press('Clear search');
    expect(field()).toHaveValue('');
    await rows(ALL);
    expect(clearButton()).toBeNull();
    expect(screen.queryByText(/^Search:/)).toBeNull();
  });

  it('removes only the search with its chip, keeping the Side', async () => {
    const { search, press, user, router } = await openList();
    await user.click(screen.getByRole('radio', { name: 'Expense' }));
    await search('lunch box');
    await rows(['Lunch box']);
    expect(screen.getByText('Search: lunch box')).toBeInTheDocument();
    await press('Remove filter: Search: lunch box');
    expect(field()).toHaveValue('');
    await rows(['Costco run', ...LUNCHES]);
    expect(router.state.location.search).toBe('?side=expense');
  });

  it('clears search and filters with "Reset", and keeps the Sort', async () => {
    const { search, press, user, router } = await openList('/entries?sort=oldest');
    await user.click(screen.getByRole('radio', { name: 'Expense' }));
    await search('lunch');
    await rows(LUNCHES);
    await press('Reset');
    expect(field()).toHaveValue('');
    await rows(ALL);
    expect(router.state.location.search).toBe('?sort=oldest');
  });
});

describe('The search and history', () => {
  it('brings words and list back with Back, and again after Forward', async () => {
    const { search, go, router } = await openList();
    await search('lunch');
    await rows(LUNCHES);
    await go('/settings');
    await go(-1);
    await rows(LUNCHES);
    expect(field()).toHaveValue('lunch');
    await go(1);
    await go(-1);
    await rows(LUNCHES);
    expect(field()).toHaveValue('lunch');
    expect(router.state.location.search).toBe('');
  });

  it('opens clean from the Entries tab, takes new words, and keeps each list its own', async () => {
    const { search, go, tapTab } = await openList();
    await search('lunch');
    await rows(LUNCHES);
    await go('/settings');
    await tapTab();
    await rows(ALL);
    expect(field()).toHaveValue('');
    await search('salary');
    await rows(['Salary pay']);
    await pause();
    expect(field()).toHaveValue('salary');
    await go(-2);
    await rows(LUNCHES);
    expect(field()).toHaveValue('lunch');
    await go(2);
    await rows(['Salary pay']);
    expect(field()).toHaveValue('salary');
  });

  it('keeps words typed just before a reload', async () => {
    const first = await openList();
    await first.search('salary');
    const { key } = first.router.state.location;
    first.unmount();
    await openList('/entries', key);
    expect(field()).toHaveValue('salary');
    await rows(['Salary pay']);
  });

  it('opens a shared address with its filters and without words', async () => {
    const first = await openList();
    await first.user.click(screen.getByRole('radio', { name: 'Income' }));
    await first.search('pay');
    const shared = `/entries${first.router.state.location.search}`;
    expect(shared).toBe('/entries?side=income');
    first.unmount();
    window.sessionStorage.clear();
    await openList(shared);
    await rows(['Salary pay']);
    expect(field()).toHaveValue('');
    expect(screen.queryByText(/^Search:/)).toBeNull();
  });
});

describe('The search with the Book switcher and the toolbar', () => {
  it('keeps the words over a Book switch, with the list and summary of that Book', async () => {
    const { search } = await openList();
    await search('lunch');
    await rows(LUNCHES);
    const summary = () => screen.getByRole('group', { name: 'Summary' });
    await waitFor(() => {
      expect(summary()).toHaveTextContent(moneyText('Expense $59.00'));
    });
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    });
    await rows(['Lunch meeting']);
    expect(field()).toHaveValue('lunch');
    await waitFor(() => {
      expect(summary()).toHaveTextContent(moneyText('Expense $44.00'));
    });
  });

  it('narrows together with Side, Sort and "Taxed only"', async () => {
    const { search, user, press } = await openList();
    await search('lunch');
    await rows(LUNCHES);
    const order = () =>
      screen.getAllByRole('button', { name: /^Lunch/ }).map((found) => found.textContent);
    await press(/^Sort:/);
    await user.click(await screen.findByRole('menuitemradio', { name: 'Largest amount' }));
    await waitFor(() => {
      expect(order()[0]).toContain('Lunch meeting');
    });
    await press(/^Sort:/);
    await user.click(await screen.findByRole('menuitemradio', { name: 'Smallest amount' }));
    await waitFor(() => {
      expect(order()[0]).toContain('Lunch box');
    });
    await user.click(screen.getByRole('radio', { name: 'Income' }));
    await rows([]);
    await user.click(screen.getByRole('radio', { name: 'All' }));
    await rows(LUNCHES);
    await press(/^More filters/);
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    await user.click(within(panel).getByRole('switch', { name: 'Taxed only' }));
    await user.click(within(panel).getByRole('button', { name: 'Apply' }));
    await rows(['Lunch meeting']);
    expect(row('Lunch box')).toBeNull();
    expect(field()).toHaveValue('lunch');
  });
});
