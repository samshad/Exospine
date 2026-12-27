// The editor is open while a level move or a Kind switch lands: a mere rename must not undo it (#738).
import { useCreateCategory } from '@/db';
import { categorySeed, testCategory, wrapperFor } from '@/db/testing';
import { openBinDatabase, writeBin } from '@/db/testing/bin-fixture';
import type { CategoryId } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useCategoryEditor } from '../hooks/use-category-editor';
import { switchesKind } from '../model/category-form';

// The question "Discard?" needs a router, and nothing here leaves the page.
vi.mock('@/shared/hooks/use-discard-blocker', async (load) => ({
  ...(await load()),
  useDiscardBlocker: () => ({ state: 'unblocked' }),
}));

const cat = (id: string, over: Parameters<typeof testCategory>[0] = {}) =>
  testCategory({ id: id as CategoryId, name: id, kind: 'expense', ...over });
const under = (main: string) => ({ parentId: main as CategoryId });

/** The editor of "bank"; `lands` writes and lets the open editor read it, `rename` saves. */
async function openEditor() {
  const database = await openBinDatabase();
  await writeBin(database, [
    ...categorySeed([cat('fees'), cat('sales', { kind: 'income' }), cat('bank', under('fees'))]),
  ]);
  const onClose = vi.fn();
  const { result } = renderHook(
    () => ({ editor: useCategoryEditor(onClose, 'bank'), create: useCreateCategory() }),
    { wrapper: wrapperFor(database) },
  );
  await waitFor(() => {
    expect(result.current.editor.form.name).toBe('bank');
  });
  return {
    result,
    lands: (sql: string) =>
      act(async () => {
        await writeBin(database, [{ sql }]);
        // Any save of a Category makes the open editor read them again.
        await result.current.create.mutateAsync(cat('another'));
      }),
    rename: async () => {
      act(() => {
        result.current.editor.change({ name: 'Charges' });
      });
      act(() => {
        result.current.editor.save();
      });
      await waitFor(() => {
        expect(onClose).toHaveBeenCalled();
      });
      return (
        await database.client.query(
          "SELECT parent_id, kind, name FROM categories WHERE id = 'bank'",
        )
      )[0];
    },
  };
}

it.each([
  ['under a main Category of the other Kind', "'sales'", { parent_id: 'sales', kind: 'income' }],
  ['to a main Category of the other Kind', 'NULL', { parent_id: null, kind: 'income' }],
])('moved %s while the form is open, a rename moves nothing back', async (_name, main, place) => {
  const app = await openEditor();
  await app.lands(`UPDATE categories SET parent_id = ${main}, kind = 'income' WHERE id = 'bank'`);
  await waitFor(() => {
    expect(app.result.current.editor.form.kind).toBe('income');
  });
  expect(await app.rename()).toEqual({ ...place, name: 'Charges' });
});

it.each([
  ['not touched, and the stored row moved on', 'income', false, 'expense', 'income', false],
  ['changed', 'income', true, 'expense', 'expense', true],
  ['changed and changed back', 'expense', true, 'expense', 'expense', false],
  ['changed back after a save that still waits', 'expense', true, 'income', 'expense', true],
  ['saved again while that save still waits', 'income', true, 'income', 'expense', true],
] as const)('the Kind was %s', (_name, kind, touched, began, stored, writes) => {
  expect(switchesKind(kind, { touched, began, stored })).toBe(writes);
});
