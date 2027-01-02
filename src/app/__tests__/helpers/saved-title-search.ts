/** Steps for the category search in the Saved Title editor (#988). */
import type { Statement } from '@/db';
import { savedTitleSeed, testSavedTitle } from '@/db/testing';
import type { CategoryId, SavedTitleId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { openApp } from './category-picker';

export const LIST = '/settings/saved-titles';
export const NEW = `${LIST}/new`;
export const EDIT = `${LIST}/t-kept`;

/** One Saved Title, "Kept", stored with the given pair. */
export const kept = (category: string, sub: string | null): Statement[] =>
  savedTitleSeed([
    testSavedTitle({
      id: 't-kept' as SavedTitleId,
      pattern: 'Kept',
      categoryId: category as CategoryId,
      subcategoryId: sub as CategoryId | null,
    }),
  ]);

/** The row of `query` for one Saved Title. */
export const row = (pattern: string, category: string, sub: string | null) => ({
  pattern,
  category_id: category,
  subcategory_id: sub,
});

/** The app on a Saved Title editor, once its fields are there. */
export async function openEditor(path: string, seed: readonly Statement[], from?: string) {
  const app = openApp(path, seed, from);
  /** The editor that is open now, also after a reload. */
  const dialog = () => screen.getByRole('dialog', { name: /^(New|Edit) Saved Title$/ });
  const ready = () => screen.findByLabelText('Title');
  await ready();

  const field = () => within(dialog()).getByRole('searchbox', { name: 'Search categories' });
  const list = (label: 'Category' | 'Subcategory') =>
    within(dialog()).getByRole('combobox', { name: label });
  /** The buttons under the field: the matches, "Not sure" and "Show all ...", as read out. */
  const rows = () =>
    within(field().closest('div') as HTMLElement)
      .queryAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent);

  const open = async (label: 'Category' | 'Subcategory') => {
    await app.user.click(list(label));
    return screen.findAllByRole('option');
  };

  return {
    ...app,
    dialog,
    ready,
    field,
    list,
    rows,
    status: () => within(dialog()).getByRole('status').textContent,
    title: () => within(dialog()).getByLabelText('Title'),
    search: async (text: string) => {
      await app.user.clear(field());
      await app.user.type(field(), text);
    },
    tap: (name: string | RegExp) => app.user.click(within(dialog()).getByRole('button', { name })),
    /** The names in one of the two lists; the list is closed again. */
    options: async (label: 'Category' | 'Subcategory') => {
      const names = (await open(label)).map((option) => option.textContent);
      await app.user.keyboard('{Escape}');
      return names;
    },
    choose: async (label: 'Category' | 'Subcategory', name: string) => {
      await open(label);
      await app.user.click(screen.getByRole('option', { name }));
    },
    /** What both lists show. */
    pair: () => [list('Category').textContent, list('Subcategory').textContent],
    save: async () => {
      await app.user.click(within(dialog()).getByRole('button', { name: /^Save$/ }));
      expect(await screen.findByText('Saved.')).toBeVisible();
      await waitFor(() => {
        expect(app.path()).toBe(LIST);
      });
    },
    stored: () =>
      app.query('SELECT pattern, category_id, subcategory_id FROM saved_titles ORDER BY pattern'),
  };
}
export type Editor = Awaited<ReturnType<typeof openEditor>>;

/** Starts the app again on the stored Saved Title of that title. */
export async function reopen(editor: Editor, pattern: string) {
  const ids = await editor.query('SELECT id, pattern FROM saved_titles');
  const id = ids.find((found) => found.pattern === pattern)?.id;
  editor.reload(`${LIST}/${String(id)}`);
  await editor.ready();
}
