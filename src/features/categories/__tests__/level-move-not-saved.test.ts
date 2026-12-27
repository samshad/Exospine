// What the person reads when a level move could not be written, waited for or long after its press.
import { act, renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { beforeEach, expect, it, vi } from 'vitest';

import type { LateCategorySave } from '@/db';
import { testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { PAGE_UNCHECKED_TEXT } from '@/shared/lib/unchecked-text';

import { useCategorySave } from '../hooks/use-category-save';
import { formFromCategory } from '../model/category-form';

const hook = vi.hoisted(() => ({
  onLate: undefined as ((late: LateCategorySave) => void) | undefined,
  save: vi.fn(),
}));

vi.mock('@/db', async (load) => {
  const none = () => ({});
  return {
    ...(await load()),
    useSaveCategory: (onLate: (late: LateCategorySave) => void) => {
      hook.onLate = onLate;
      return { mutateAsync: hook.save };
    },
    useCreateCategory: none,
    useCategoryEntryFacts: none,
    useTaxFilings: none,
    useBooks: none,
    useTaxEnabled: none,
    useBudgets: none,
    useBudgetLimits: none,
  };
});
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const TEXT = "Couldn't save Bank. Nothing was changed.";
const fees = testCategory({ id: 'fees' as CategoryId, name: 'Fees' });
const food = testCategory({ id: 'food' as CategoryId, name: 'Food' });
const bank = testCategory({ id: 'bank' as CategoryId, name: 'Bank', parentId: fees.id });

const press = async () => {
  const session = {
    submitting: { current: false },
    run: <Result>(
      write: () => Promise<Result>,
      done: (result: Result) => void,
      failed: (error: unknown) => void,
    ) => void write().then(done, failed),
  };
  const { result } = renderHook(() =>
    useCategorySave({
      entryId: bank.id,
      editing: true,
      status: 'ready',
      form: formFromCategory({ ...bank, parentId: food.id }),
      kindTouched: false,
      stored: bank,
      all: [fees, food, bank],
      newCategoryId: 'x',
      subcategoryOrder: null,
      session: session as never,
      setNameError: vi.fn(),
    }),
  );
  await act(async () => {
    result.current.save();
    await Promise.resolve();
  });
};

beforeEach(() => {
  vi.clearAllMocks();
});

it('waited for: says that nothing was changed', async () => {
  hook.save.mockRejectedValue(new Error('Not saved.'));
  await press();
  expect(hook.save.mock.lastCall?.[0]).toMatchObject({ move: { category: { parentId: food.id } } });
  expect(vi.mocked(toast.error).mock.calls).toEqual([[TEXT]]);
  expect(toast).not.toHaveBeenCalled();
});

it('written but not checked: does not say that nothing was changed', async () => {
  hook.save.mockRejectedValue(new UncheckedSaveError(new Error('unreadable')));
  await press();
  expect(vi.mocked(toast.error).mock.calls).toEqual([[PAGE_UNCHECKED_TEXT]]);
  expect(toast).not.toHaveBeenCalled();
});

it('late: says the same', async () => {
  hook.save.mockResolvedValue({ kind: 'saved' });
  await press();
  hook.onLate?.({ kind: 'failed', category: bank });
  expect(vi.mocked(toast.error).mock.calls).toEqual([[TEXT]]);
});
