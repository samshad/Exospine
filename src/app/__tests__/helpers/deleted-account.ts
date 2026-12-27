import type { openSchedule } from './schedule-app';

export const ACCOUNT_GONE = 'Its account no longer exists.';

/**
 * Deletes the Account behind the open screen, as another Device does: the row, then its Delete
 * Marker. Two writes, because one that leaves an Entry on a deleted Account is itself refused.
 */
export async function deleteAccountElsewhere(
  { write }: Pick<ReturnType<typeof openSchedule>, 'write'>,
  id: string,
) {
  const gone = await write(`DELETE FROM accounts WHERE id = '${id}'`);
  const marked = await write(
    `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
      VALUES ('gone-${id}', 'accounts', '${id}', 1, 1, 1)`,
  );
  if (gone?.saved !== true || marked?.saved !== true)
    throw new Error('the Account was not deleted');
}
