import type { Entry } from '@/domain';
import { act } from '@testing-library/react';

import { wait } from './undo-close-setup';
import type { LoanApp } from './undo-loan-setup';

/** Deletes one Entry as its own screen does; the group id for Undo. */
export const single = (app: LoanApp, entry: Entry) => {
  wait();
  return act(() => app.hooks.current.deleteEntry.mutateAsync({ entry, categoryName: null }));
};

/** Deletes a selection as one action; the group id for Undo. */
export const bulk = async (app: LoanApp, ...entries: Entry[]) => {
  wait();
  const rows = entries.map((entry) => ({ entry, accountName: null, categoryName: null }));
  const { groupId } = await act(() => app.hooks.current.bulkDelete.mutateAsync({ rows }));
  if (groupId === null) throw new Error('Nothing was deleted');
  return groupId;
};

export const undo = (app: LoanApp, groupId: string) => {
  wait();
  return act(() => app.hooks.current.undo.mutateAsync(groupId));
};

/** Markers stay for good: a live row must be newer than its own, or another Device drops it. */
export const beatenRows = (app: LoanApp) =>
  app.storage.query(
    `SELECT e.id FROM entries e JOIN delete_markers m
      ON m.table_name = 'entries' AND m.row_id = e.id AND m.deleted_at >= e.updated_at`,
  );
