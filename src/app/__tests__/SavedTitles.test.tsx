import { categorySeed, savedTitleSeed, testCategory, testSavedTitle } from '@/db/testing';
import type { CategoryId, SavedTitleId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const cat = (text: string) => text as CategoryId;
const st = (text: string) => text as SavedTitleId;

const CATEGORIES = categorySeed([
  testCategory({ id: cat('c-food'), name: 'Food', sortOrder: 0 }),
  testCategory({ id: cat('c-coffee'), name: 'Coffee', parentId: cat('c-food') }),
  testCategory({ id: cat('c-fun'), name: 'Fun', sortOrder: 1 }),
]);
const TITLES = savedTitleSeed([
  testSavedTitle({
    id: st('t-star'),
    pattern: 'Starbucks',
    categoryId: cat('c-food'),
    subcategoryId: cat('c-coffee'),
  }),
  testSavedTitle({
    id: st('t-apple'),
    pattern: 'apple store',
    matchMode: 'exact',
    categoryId: cat('c-fun'),
  }),
  testSavedTitle({ id: st('t-corner'), pattern: 'Corner Store', categoryId: cat('c-food') }),
]);
const SEED = [...ONBOARDED, ...CATEGORIES, ...TITLES];
const SWITCH_OFF = {
  sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('autoAddTitles', 'false', 1)",
  params: [],
};

const rows = () =>
  within(screen.getByRole('main'))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('Saved Titles list', () => {
  it('lists every rule A to Z with the Exact chip and Category path, each a link', async () => {
    renderApp({ path: '/settings/saved-titles', seed: SEED });
    expect(await screen.findByRole('heading', { level: 1, name: 'Saved Titles' })).toBeVisible();
    expect(screen.getByText("Fill in the Category from an Entry's title")).toBeVisible();
    await screen.findByText('Starbucks');
    expect(rows()).toEqual(['apple storeExactFun', 'Corner StoreFood', 'StarbucksFood › Coffee']);
    expect(screen.getByRole('link', { name: /Starbucks/ })).toHaveAttribute(
      'href',
      '/settings/saved-titles/t-star',
    );
    expect(screen.getByRole('link', { name: 'Add title' })).toHaveAttribute(
      'href',
      '/settings/saved-titles/new',
    );
  });

  it('shows the empty text when there are no Saved Titles', async () => {
    renderApp({ path: '/settings/saved-titles', seed: [...ONBOARDED, ...CATEGORIES] });
    expect(await screen.findByText('No Saved Titles yet.')).toBeVisible();
  });

  it('narrows by search ignoring case and spaces, and says when nothing matches', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/saved-titles', seed: SEED });
    await screen.findByText('Starbucks');
    const search = screen.getByRole('searchbox', { name: 'Search titles' });
    await user.type(search, '  STORE ');
    expect(rows()).toEqual(['apple storeExactFun', 'Corner StoreFood']);
    await user.clear(search);
    await user.type(search, 'zzz');
    expect(await screen.findByText('No titles match "zzz".')).toBeVisible();
    expect(screen.queryByText('No Saved Titles yet.')).not.toBeInTheDocument();
    await user.clear(search);
    expect(rows()).toHaveLength(3);
  });

  it('shows the switch on by default and saves when toggled', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/saved-titles', seed: SEED });
    const toggle = await screen.findByRole('switch', { name: 'Automatically Add Titles' });
    expect(toggle).toBeChecked();
    expect(screen.getByText("Learn a title's Category each time you save an Entry.")).toBeVisible();
    await user.click(toggle);
    await waitFor(() => {
      expect(toggle).not.toBeChecked();
    });
    await user.click(toggle);
    await waitFor(() => {
      expect(toggle).toBeChecked();
    });
  });

  it('reads a stored off setting as off', async () => {
    renderApp({ path: '/settings/saved-titles', seed: [...SEED, SWITCH_OFF] });
    const toggle = await screen.findByRole('switch', { name: 'Automatically Add Titles' });
    await waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    expect(toggle).not.toBeChecked();
  });

  it('shows no failure text while the switch is retrying', async () => {
    const user = userEvent.setup();
    const failWrites = {
      sql: "CREATE TRIGGER t BEFORE INSERT ON synced_settings BEGIN SELECT RAISE(ABORT, 'disk full'); END",
      params: [],
    };
    renderApp({
      path: '/settings/saved-titles',
      start: controlledStart([...SEED, failWrites]).start,
    });
    await user.click(await screen.findByRole('switch', { name: 'Automatically Add Titles' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText("Couldn't save that change. Try again.")).toBeNull();
  });

  it('shows the failure text when the switch is refused', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart(SEED);
    renderApp({ path: '/settings/saved-titles', start: controlled.start });
    const toggle = await screen.findByRole('switch', { name: 'Automatically Add Titles' });
    await waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    controlled.stop();
    await user.click(toggle);
    expect(await screen.findByText("Couldn't save that change. Try again.")).toBeVisible();
  });

  it('says the Saved Titles could not load and shows them after Retry', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart(SEED);
    controlled.control.failReads = /FROM saved_titles/;
    renderApp({ path: '/settings/saved-titles', start: controlled.start });

    expect(await screen.findByText('Could not load your Saved Titles.')).toBeInTheDocument();
    expect(screen.queryByText('Starbucks')).not.toBeInTheDocument();
    controlled.control.failReads = null;
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Retry' }));
    });

    expect(await screen.findByText('Starbucks')).toBeVisible();
    expect(screen.queryByText('Could not load your Saved Titles.')).not.toBeInTheDocument();
  });
});
