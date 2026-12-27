// What the person reads when a kept Undo of a Category delete ends badly, long after its toast.
import { act, renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { expect, it, vi } from 'vitest';

import type { LateUndoGroup } from '@/db';
import { testCategory } from '@/db/testing';
import type { Category, CategoryId } from '@/domain';
import { showUndoToast } from '@/shared/lib/undo-toast';

import { useCategoryDelete } from '../hooks/use-category-delete';

const kept = vi.hoisted(() => ({
  onLate: undefined as ((late: LateUndoGroup) => void) | undefined,
}));

vi.mock('@/db', async (load) => ({
  ...(await load()),
  useDeleteCategory: () => ({
    mutateAsync: ({ category }: { category: Category }) =>
      Promise.resolve({ kind: 'deleted', groupId: category.id }),
  }),
  useUndoGroup: (onLate: (late: LateUndoGroup) => void) => {
    kept.onLate = onLate;
    return { mutateAsync: () => Promise.resolve() };
  },
}));
vi.mock('../hooks/use-category-archive', () => ({ useArchiveCategoryRun: () => vi.fn() }));
vi.mock('@/shared/lib/undo-toast', () => ({ showUndoToast: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const main = testCategory({ id: 'm' as CategoryId, name: 'Main', parentId: null });
const sub = testCategory({ id: 's' as CategoryId, name: 'Sub', parentId: main.id });

const session = {
  controls: { saving: false },
  run: <Result>(
    write: () => Promise<Result>,
    done: (result: Result) => void,
    failed: (error: unknown) => void,
  ) => void write().then(done, failed),
};

it('names the thing of that delete, also after another one was deleted', async () => {
  const { result } = renderHook(() =>
    useCategoryDelete(main, [main, sub], session as never, vi.fn()),
  );
  for (const press of [
    () => {
      result.current.runRow(sub);
    },
    () => {
      result.current.run();
    },
  ]) {
    await act(async () => {
      press();
      await Promise.resolve();
    });
    const options = vi.mocked(showUndoToast).mock.lastCall?.[1];
    expect(options?.uncheckedMessage).toMatch(/^Could not check whether this was undone/);
    await act(async () => {
      await options?.undo();
    });
  }

  kept.onLate?.({ kind: 'failed', error: new Error('x') as never, groupId: sub.id });
  expect(toast.error).toHaveBeenLastCalledWith(
    "Couldn't undo. The subcategory is in Recently Deleted.",
  );
  kept.onLate?.({ kind: 'failed', error: new Error('x') as never, groupId: main.id });
  expect(toast.error).toHaveBeenLastCalledWith(
    "Couldn't undo. The category is in Recently Deleted.",
  );
  kept.onLate?.({ kind: 'unchecked' });
  expect(toast.error).toHaveBeenLastCalledWith(
    'Could not check whether this was undone. Look in Recently Deleted before you try again.',
  );
});
