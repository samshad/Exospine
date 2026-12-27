import { categorySeed, testCategory } from '@/db/testing';
import type { StartupResult } from '@/db';
import type { CategoryId } from '@/domain';
import { UNDO_WINDOW_MS } from '@/shared/lib/undo-window';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const cat = (text: string) => text as CategoryId;

const SEED = [
  ...ONBOARDED,
  ...categorySeed([
    testCategory({ id: cat('x-food'), name: 'Zed Food', sortOrder: 20 }),
    testCategory({ id: cat('x-coffee'), name: 'Zed Coffee', parentId: cat('x-food') }),
    testCategory({ id: cat('x-tea'), name: 'Zed Tea', parentId: cat('x-food'), isArchived: true }),
    testCategory({ id: cat('x-pets'), name: 'Zed Pets', sortOrder: 22 }),
    testCategory({ id: cat('x-old'), name: 'Zed Old', isArchived: true }),
    testCategory({
      id: cat('x-oldsub'),
      name: 'Zed Sub',
      parentId: cat('x-old'),
      isArchived: true,
    }),
  ]),
];

afterEach(() => {
  vi.useRealTimers();
});

const FAIL_UPDATES = {
  sql: "CREATE TRIGGER t BEFORE UPDATE ON categories BEGIN SELECT RAISE(ABORT, 'disk full'); END",
  params: [],
};

async function open(categoryId: string, start?: () => Promise<StartupResult>) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  if (start === undefined) renderApp({ path: `/settings/categories/${categoryId}`, seed: SEED });
  else renderApp({ path: `/settings/categories/${categoryId}`, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await screen.findByRole('dialog', { name: /^Edit (sub)?category$/ });
  await screen.findByLabelText('Category name');
  return user;
}

async function choose(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: 'Actions' }));
  await user.click(await screen.findByRole('menuitem', { name }));
}

describe('Category archive', () => {
  it('archives a main with its active Subcategories and Undo brings back only those', async () => {
    const user = await open('x-food');
    await choose(user, 'Archive');
    expect(await screen.findByText('Zed Food and 1 subcategory archived')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit category' })).not.toBeInTheDocument();
    });
    // Zed Old, Zed Sub, Zed Tea and now Zed Food, Zed Coffee
    expect(await screen.findByRole('button', { name: 'Archived (5)' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    // back: Food and Coffee; Tea (archived beforehand) stays, with Old and Sub
    expect(await screen.findByRole('button', { name: 'Archived (3)' })).toBeVisible();
  });

  it('drops unsaved edits without the discard prompt', async () => {
    const user = await open('x-pets');
    await user.type(screen.getByLabelText('Category name'), ' extra');
    await choose(user, 'Archive');
    expect(await screen.findByText('Zed Pets archived')).toBeVisible();
    expect(screen.queryByText(/Discard changes/)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('lets the Undo expire after 5 seconds and keeps the Category archived', async () => {
    const user = await open('x-pets');
    await choose(user, 'Archive');
    expect(await screen.findByText('Zed Pets archived')).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    });
    await waitFor(() => {
      expect(screen.queryByText('Zed Pets archived')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Archived (4)' })).toBeVisible();
  });

  it('unarchives a Subcategory and brings its archived parent back', async () => {
    const user = await open('x-oldsub');
    await choose(user, 'Unarchive');
    expect(await screen.findByText('Zed Sub unarchived')).toBeVisible();
    // only Zed Tea stays archived
    expect(await screen.findByRole('button', { name: 'Archived (1)' })).toBeVisible();
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
    const main = within(await screen.findByRole('main'));
    expect(main.getByText('Zed Old')).toBeVisible();
  });

  it('blocks Save and Cancel while Archive runs, and still shows the Undo toast', async () => {
    const { start, holdWrites } = controlledStart(SEED);
    const user = await open('x-pets', start);
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    const archiveItem = await screen.findByRole('menuitem', { name: 'Archive' });
    const release = holdWrites();
    // All three happen while the archive write is held in flight.
    await user.click(archiveItem);
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Edit category' })).toBeInTheDocument();
    release();
    expect(await screen.findByText('Zed Pets archived')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });

  it('shows no failure text while the archive is retrying, and the banner counts it', async () => {
    const user = await open('x-pets', controlledStart([...SEED, FAIL_UPDATES]).start);
    await choose(user, 'Archive');
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText("Couldn't archive Zed Pets. Nothing was changed.")).toBeNull();
  });

  it('shows no failure text while the unarchive is retrying', async () => {
    const user = await open('x-old', controlledStart([...SEED, FAIL_UPDATES]).start);
    await choose(user, 'Unarchive');
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText("Couldn't unarchive Zed Old. Nothing was changed.")).toBeNull();
  });

  it('shows the failure text when the archive is refused', async () => {
    const c = controlledStart(SEED);
    const user = await open('x-pets', c.start);
    c.stop();
    await choose(user, 'Archive');
    expect(
      await screen.findByText("Couldn't archive Zed Pets. Nothing was changed."),
    ).toBeVisible();
  });
});
