import { act, screen } from '@testing-library/react';

import { BANK_FILE, type openImport } from './import-twice';
import { GONE } from './refused-import';

const SAVED = 'Saved 2 entries (0 skipped).';
export const LATE = /^Not saved: .*Its account no longer exists\./;
/** Deletes the Cash Account behind the screen, so an import into it is refused. */
export const DELETE_CASH = [
  {
    sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
      SELECT 'm-cash', 'accounts', id, 0, 0, 0 FROM accounts WHERE name = 'Cash'`,
  },
  { sql: "DELETE FROM accounts WHERE name = 'Cash'" },
];

type App = Awaited<ReturnType<typeof openImport>>;

/** Confirm `lines`, and the write does not end until the returned function is called. */
export async function sending(app: App, lines: readonly string[] = BANK_FILE) {
  await app.pick(lines);
  const open = app.hold();
  await app.confirm();
  return async () => {
    act(() => {
      open();
    });
    await app.settle();
  };
}

/** Every message about an import that stands on the screen, by what it says. */
export const told = () => ({
  complete: screen.queryAllByText('Import Complete').length,
  counts: screen.queryAllByText(SAVED).length,
  lasting: screen.queryAllByText(LATE).length,
  refused: screen.queryAllByText(GONE).length,
});
export const NOTHING = { complete: 0, counts: 0, lasting: 0, refused: 0 };
export const ONE_COMPLETE = { ...NOTHING, complete: 1, counts: 1 };
